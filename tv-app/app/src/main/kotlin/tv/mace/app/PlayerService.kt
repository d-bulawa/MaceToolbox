package tv.mace.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import tv.mace.core.Identity
import tv.mace.core.PcmChunk
import tv.mace.core.Session
import tv.mace.core.SessionHost
import tv.mace.core.TrackColors
import tv.mace.core.TrackInfo
import tv.mace.core.b64url
import tv.mace.core.unb64url
import kotlin.math.pow
import kotlin.math.roundToInt

/** Keeps the TV registered as a player in Music Assistant while it is on, and plays the sound. */
class PlayerService : Service(), SessionHost {
    private val main = Handler(Looper.getMainLooper())
    private val prefs by lazy { getSharedPreferences("mace", MODE_PRIVATE) }
    private val am by lazy { getSystemService(AudioManager::class.java) }
    private val pm by lazy { getSystemService(PowerManager::class.java) }
    private val http = Session.client()
    private val discovery by lazy { Discovery(this) { url -> main.post { foundUrl = url; if (session == null) connect() } } }
    private lateinit var identity: Identity
    private var foundUrl: String? = null
    private var session: Session? = null
    private var tries = 0
    private var focus: AudioFocusRequest? = null
    private val cpuLock by lazy { pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "mace:play").apply { setReferenceCounted(false) } }
    @Suppress("DEPRECATION")
    private val wifiLock by lazy {
        getSystemService(WifiManager::class.java)
            .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "mace:play").apply { setReferenceCounted(false) }
    }

    // ── life cycle ──────────────────────────────────────────────────────────

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("player", getString(R.string.app_name), NotificationManager.IMPORTANCE_LOW))
        val n = Notification.Builder(this, "player")
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(getString(R.string.notif))
            .setContentIntent(PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
            .build()
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) else startForeground(1, n)

        identity = prefs.getString("key", null)?.let { Identity(unb64url(it)) }
            ?: Identity.generate().also { prefs.edit().putString("key", b64url(it.priv)).commit() }
        Engine.outputDelayMs = prefs.getInt("delay", 0)
        Engine.playerName = name
        applyGain()
        registerReceiver(system, IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON); addAction(Intent.ACTION_SCREEN_OFF); addAction(VOLUME_CHANGED)
        }, if (Build.VERSION.SDK_INT >= 33) Context.RECEIVER_EXPORTED else 0)
        Engine.command = { c -> session?.command(c) }
        discovery.start()
        main.postDelayed({ if (foundUrl == null && session == null) { Engine.link = Engine.Link.NOT_FOUND; Engine.changed() } }, 12_000)
        connect()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_ADDRESS) { session?.close("user_request"); tries = 0; reconnectIn(200) }
        return START_STICKY
    }

    override fun onDestroy() {
        session?.close("shutdown")
        discovery.stop()
        Engine.audio.stop()
        unregisterReceiver(system)
        super.onDestroy()
    }

    /** Total time the device was suspended since its start. */
    private fun sleptMs() = SystemClock.elapsedRealtime() - SystemClock.uptimeMillis()
    private var offAt = 0L

    private val system = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            when (i.action) {
                Intent.ACTION_SCREEN_OFF -> { offAt = sleptMs(); if (Engine.playing) session?.let { if (!it.command("pause")) it.leave() } }
                Intent.ACTION_SCREEN_ON -> {
                    tries = 0
                    // the TV really slept: that connection is dead and the clock stood still, so start over at once
                    if (session != null && !Engine.playing && sleptMs() - offAt > 3000) session?.close("restart")
                    if (session == null) reconnectIn(0) else main.postDelayed({ if (session == null) reconnectIn(0) }, 300)
                }
                VOLUME_CHANGED -> session?.let { s -> io { s.sendState() } }
            }
        }
    }

    // ── connection ──────────────────────────────────────────────────────────

    private val reconnect = Runnable { connect() }
    private fun reconnectIn(ms: Long) { main.removeCallbacks(reconnect); main.postDelayed(reconnect, ms) }

    private fun connect() {
        if (session != null) return
        val url = manualUrl(prefs.getString("address", "").orEmpty()) ?: foundUrl ?: return
        Engine.server = url.removePrefix("ws://").substringBefore("/")
        Engine.host = Engine.server.replace(Regex(":\\d+$"), "")
        Engine.link = Engine.Link.CONNECTING
        Engine.clock.reset()
        Engine.changed()
        session = Session(http, url, identity, this, Engine.clock).also { it.open() }
    }

    override fun onReady(serverName: String, active: Boolean) {
        Log.i(TAG, "connected to $serverName, active=$active")
        tries = 0
        Engine.server = serverName
        Engine.link = if (active) Engine.Link.READY else Engine.Link.WAITING
        Engine.changed()
    }

    override fun onClosed(reason: String) {
        Log.i(TAG, "connection closed: $reason")
        main.post {
            session = null
            Engine.link = if (foundUrl == null && prefs.getString("address", "").isNullOrEmpty()) Engine.Link.SEARCHING else Engine.Link.CONNECTING
            Engine.changed()
            reconnectIn((1000L shl tries.coerceAtMost(4)).coerceAtMost(15_000))
            tries++
        }
    }

    // ── what the server sends ───────────────────────────────────────────────

    override fun nowUs() = System.nanoTime() / 1000
    override val name: String
        get() = prefs.getString("name", null)
            // not just the TV's name: Google Cast may already list the TV under that one
            ?: "${(Settings.Global.getString(contentResolver, Settings.Global.DEVICE_NAME) ?: Build.MODEL).take(30)} (Mace)"
    override val product: String get() = Build.MODEL.take(40)
    override val maker: String get() = Build.MANUFACTURER.take(40)
    override val version: String get() = BuildConfig.VERSION_NAME

    override fun onRename(name: String) { prefs.edit().putString("name", name).apply(); Engine.playerName = name; Engine.changed() }

    override var outputDelayMs: Int
        get() = Engine.outputDelayMs
        set(v) { Engine.outputDelayMs = v; prefs.edit().putInt("delay", v).apply() }

    // Volume: the TV's own volume, so the remote and the slider in Mace Music are the same thing.
    // Where the TV hands the volume to other gear and reports it as fixed, the app turns the samples down.
    override var volume: Int
        get() = if (am.isVolumeFixed) prefs.getInt("volume", 100)
        else (am.getStreamVolume(AudioManager.STREAM_MUSIC) * 100f / am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)).roundToInt()
        set(v) {
            if (am.isVolumeFixed) { prefs.edit().putInt("volume", v).apply(); applyGain() }
            else runCatching { am.setStreamVolume(AudioManager.STREAM_MUSIC, (v * am.getStreamMaxVolume(AudioManager.STREAM_MUSIC) / 100f).roundToInt(), 0) }
        }

    override var muted: Boolean
        get() = if (am.isVolumeFixed) prefs.getBoolean("muted", false) else am.isStreamMute(AudioManager.STREAM_MUSIC)
        set(v) {
            if (am.isVolumeFixed) { prefs.edit().putBoolean("muted", v).apply(); applyGain() }
            else runCatching { am.adjustStreamVolume(AudioManager.STREAM_MUSIC, if (v) AudioManager.ADJUST_MUTE else AudioManager.ADJUST_UNMUTE, 0) }
        }

    private var held = false
    private fun applyGain() {
        val base = if (!am.isVolumeFixed) 1f else if (prefs.getBoolean("muted", false)) 0f else (prefs.getInt("volume", 100) / 100f).pow(1.5f)
        Engine.audio.gain = if (held) 0f else base
    }

    override fun onStream(on: Boolean) {
        Log.i(TAG, "stream ${if (on) "start" else "end"}")
        Engine.playing = on
        if (on) { Engine.resumable = true; Engine.pausing = false }
        if (on) {
            cpuLock.acquire(6 * 3600_000L); wifiLock.acquire()
            Engine.audio.start()
            main.post { takeFocus(); showScreen() }
        } else {
            Engine.audio.stop()
            Engine.clear(null)
            cpuLock.release(); wifiLock.release()
            main.post { if (!Engine.playing) dropFocus() }
        }
        Engine.changed()
    }

    override fun onAudio(chunk: PcmChunk) = Engine.add(chunk)
    override fun onClear(fromServerUs: Long?) = Engine.clear(fromServerUs)
    override fun onTrack(track: TrackInfo?) { Engine.track = track; Engine.changed() }
    override fun onColors(colors: TrackColors?) { Engine.colors = colors }
    override fun onCover(image: ByteArray?) { Engine.cover = image; Engine.coverId++ }
    override fun onBeat(ts: Long, downbeat: Boolean) = Engine.beat(ts, downbeat)
    override fun onBeatsAvailable(on: Boolean) { Engine.timeline.serverBeats = on }
    override fun onBeatsClear(fromServerUs: Long?) = Engine.timeline.clearBeats(fromServerUs ?: Long.MIN_VALUE)

    // ── the TV around us ────────────────────────────────────────────────────

    private fun takeFocus() {
        if (!Engine.playing) return
        val r = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setOnAudioFocusChangeListener({ change ->
                when (change) {
                    // another app plays now: stop here, the TV stays in the player list
                    AudioManager.AUDIOFOCUS_LOSS -> session?.let { s -> io { if (!s.command("pause")) s.leave() } }
                    AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> { held = true; applyGain() }
                    AudioManager.AUDIOFOCUS_GAIN -> { held = false; applyGain() }
                }
            }, main).build()
        dropFocus()
        focus = r
        am.requestAudioFocus(r)
    }

    private fun dropFocus() { focus?.let { am.abandonAudioFocusRequest(it) }; focus = null; held = false; applyGain() }

    /** Music was sent to the TV: switch the panel on if needed and bring the picture to the front. */
    private fun showScreen() {
        if (Engine.screenVisible && pm.isInteractive) return
        if (!pm.isInteractive) {
            @Suppress("DEPRECATION")
            pm.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP, "mace:wake").acquire(5000)
        }
        runCatching {
            startActivity(Intent(this, MainActivity::class.java).putExtra(EXTRA_AUTO, true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
        }
    }

    private fun io(run: () -> Unit) = Thread(run, "send").start()

    companion object {
        const val TAG = "MaceTV"
        const val ACTION_ADDRESS = "address"
        const val EXTRA_AUTO = "auto"
        private const val VOLUME_CHANGED = "android.media.VOLUME_CHANGED_ACTION"

        fun start(ctx: Context, action: String? = null) {
            ctx.startForegroundService(Intent(ctx, PlayerService::class.java).setAction(action))
        }

        /** "192.168.178.20", "nas:8927" or a full ws:// address; null when empty. */
        fun manualUrl(text: String): String? {
            val t = text.trim().removePrefix("http://").removePrefix("ws://").trimEnd('/')
            if (t.isEmpty()) return null
            val host = t.substringBefore('/')
            val path = t.substringAfter('/', "").ifEmpty { "sendspin" }
            return "ws://${if (host.substringAfterLast(']').contains(':')) host else "$host:8927"}/$path"
        }
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            runCatching { PlayerService.start(ctx) }
        }
    }
}
