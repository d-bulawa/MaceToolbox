package tv.mace.app

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.InputType
import android.text.TextUtils
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import okhttp3.OkHttpClient
import tv.mace.core.FileCheck
import tv.mace.core.LyricsFinder
import tv.mace.core.MusicAssistant
import tv.mace.core.SignInException
import tv.mace.core.findLyrics
import java.util.Locale
import java.util.concurrent.TimeUnit

class MainActivity : Activity() {
    private lateinit var viz: VizView
    private lateinit var idle: LinearLayout
    private lateinit var status: TextView
    private lateinit var allow: Button
    private lateinit var address: Button
    private lateinit var signIn: Button
    private lateinit var title: TextView
    private lateinit var artist: TextView
    private lateinit var stats: TextView
    private lateinit var hint: TextView
    private lateinit var keys: TextView
    private lateinit var words: LyricsView
    private lateinit var wordsNote: TextView
    private val main = Handler(Looper.getMainLooper())
    private val prefs by lazy { getSharedPreferences("mace", MODE_PRIVATE) }
    private val refresh: () -> Unit = { main.post { update() } }
    private var auto = false
    private var wasPlaying = false

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        auto = intent.getBooleanExtra(PlayerService.EXTRA_AUTO, false)
        PlayerService.start(this)
        viz = VizView(this).apply { offsetMs = prefs.getInt("picture", 0) }

        title = text(34f, true); artist = text(21f, false).apply { alpha = 0.75f }
        val track = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            for (t in listOf(title, artist)) { t.maxLines = 1; t.ellipsize = TextUtils.TruncateAt.END; addView(t) }
        }
        status = text(24f, false).apply { gravity = Gravity.CENTER; maxWidth = dp(620); setShadowLayer(12f, 0f, 2f, 0x99000000.toInt()) }
        address = pill(R.string.address) { askAddress() }
        signIn = pill(R.string.sign_in) { askSignIn() }
        allow = pill(R.string.allow_open) { openOverlaySetting() }
        idle = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
            addView(status, LinearLayout.LayoutParams(-2, -2).apply { bottomMargin = dp(28) })
            addView(allow, LinearLayout.LayoutParams(-2, -2).apply { bottomMargin = dp(12) })
            addView(signIn, LinearLayout.LayoutParams(-2, -2))
            addView(address, LinearLayout.LayoutParams(-2, -2))
        }
        stats = text(15f, false).apply {
            visibility = View.GONE; setPadding(dp(18), dp(14), dp(18), dp(14)); setLineSpacing(0f, 1.15f)
            background = GradientDrawable().apply { cornerRadius = dp(18).toFloat(); setColor(0xB3141B20.toInt()) }
        }
        hint = text(20f, true).apply {
            visibility = View.GONE; setPadding(dp(22), dp(10), dp(22), dp(10))
            background = GradientDrawable().apply { cornerRadius = dp(30).toFloat(); setColor(0xB3141B20.toInt()) }
        }
        keys = text(17f, false).apply {
            visibility = View.GONE; setPadding(dp(20), dp(10), dp(20), dp(10))
            background = GradientDrawable().apply { cornerRadius = dp(30).toFloat(); setColor(0xB3141B20.toInt()) }
        }
        words = LyricsView(this).apply { position = { Engine.positionMs() + viz.offsetMs }; visibility = View.GONE }
        wordsNote = text(17f, false).apply { alpha = 0.75f; gravity = Gravity.CENTER; visibility = View.GONE }
        lyricsOn = prefs.getBoolean("lyrics", false)
        setContentView(FrameLayout(this).apply {
            addView(viz, FrameLayout.LayoutParams(-1, -1))
            addView(words, FrameLayout.LayoutParams(dp(880), dp(330), Gravity.CENTER).apply { bottomMargin = dp(16) })
            addView(wordsNote, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply { topMargin = dp(34) })
            // 5 % margin: some TVs cut the edges
            addView(track, FrameLayout.LayoutParams(dp(420), -2, Gravity.BOTTOM or Gravity.START).apply { setMargins(dp(48), 0, 0, dp(34)) })
            addView(idle, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))
            addView(stats, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.END).apply { setMargins(0, dp(30), dp(48), 0) })
            addView(keys, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.END).apply { setMargins(0, 0, dp(48), dp(34)) })
            addView(hint, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply { bottomMargin = dp(34) })
        })
        update()
    }

    override fun onNewIntent(i: Intent) { super.onNewIntent(i); if (!Engine.screenVisible) auto = i.getBooleanExtra(PlayerService.EXTRA_AUTO, false) }

    override fun onStart() { super.onStart(); Engine.screenVisible = true; Engine.listen(refresh); update(); main.post(statsTick) }
    override fun onStop() { super.onStop(); Engine.screenVisible = false; Engine.unlisten(refresh); main.removeCallbacks(statsTick) }
    override fun onResume() { super.onResume(); viz.onResume(); if (android.os.Build.VERSION.SDK_INT >= 30) window.insetsController?.hide(WindowInsets.Type.systemBars()) }
    override fun onPause() { super.onPause(); viz.onPause() }

    private val goBack = Runnable {
        if (Engine.playing) return@Runnable
        Engine.resumable = false
        update(); viz.dim = false
        if (auto) { auto = false; moveTaskToBack(true) }
    }
    private var waitingPaused: Boolean? = null

    private fun update() {
        val on = Engine.playing
        val paused = Engine.paused
        val show = on || paused
        if (on && !wasPlaying) { showKeys(); viz.stats.reset = true; Engine.audio.sync.clearStats() }
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // opened by the music itself: a minute after the end (ten after a pause) give the TV back to what was on before
        val waiting = if (on) null else paused
        if (waiting != waitingPaused) {
            waitingPaused = waiting
            main.removeCallbacks(goBack)
            if (waiting != null) main.postDelayed(goBack, if (paused) 600_000 else 60_000)
        }
        val t = Engine.track
        setText(title, if (show) t?.title?.ifBlank { null } ?: getString(R.string.playing) else "")
        setText(artist, if (!show) "" else if (paused) listOf(t?.artist.orEmpty(), getString(R.string.paused)).filter { it.isNotBlank() }.joinToString(" · ") else t?.artist.orEmpty())
        idle.visibility = if (show) View.GONE else View.VISIBLE
        val link = Engine.link
        setText(status, when (link) {
            Engine.Link.SEARCHING -> getString(R.string.searching)
            Engine.Link.NOT_FOUND -> getString(R.string.not_found)
            Engine.Link.CONNECTING -> getString(R.string.connecting, Engine.server)
            Engine.Link.WAITING -> getString(R.string.waiting, Engine.server)
            Engine.Link.READY -> getString(R.string.ready, Engine.playerName)
        })
        address.visibility = if (link == Engine.Link.READY || link == Engine.Link.WAITING) View.GONE else View.VISIBLE
        signIn.visibility = if (link != Engine.Link.READY || token() != null) View.GONE else View.VISIBLE
        allow.visibility = if (Settings.canDrawOverlays(this)) View.GONE else View.VISIBLE
        if (!show) keys.visibility = View.GONE else if (paused != wasPaused) showKeys()
        wasPlaying = on; wasPaused = paused
        updateLyrics(show)
    }

    // ── lyrics ──────────────────────────────────────────────────────────────

    private var lyricsOn = false
    private var lyricsFor = ""
    private var wasPaused = false
    private val http by lazy { OkHttpClient.Builder().callTimeout(20, TimeUnit.SECONDS).followRedirects(false).build() }
    private val finder by lazy { LyricsFinder(http) }

    /** The token goes only to the address it was made at, never to another server that turns up in the network. */
    private fun token() = prefs.getString("ma-token", null)?.takeIf { prefs.getString("ma-host", null) == Engine.host }

    private fun updateLyrics(show: Boolean) {
        val t = Engine.track
        if (!lyricsOn || !show || t == null || t.title.isBlank()) {
            words.visibility = View.GONE; wordsNote.visibility = View.GONE; viz.dim = false
            return
        }
        words.durationMs = t.durationMs
        val key = "${t.title}\n${t.artist}\n${t.durationMs / 1000}"
        if (key != lyricsFor) {
            lyricsFor = key; words.lyrics = null
            setText(wordsNote, getString(R.string.lyrics_searching))
            Thread {
                val ma = token()?.let { k -> prefs.getString("ma-base", null)?.let { b -> runCatching { MusicAssistant(http, b, k) }.getOrNull() } }
                val r = runCatching { findLyrics(ma, finder, t.title, t.artist, t.durationMs) }
                main.post {
                    if (key != lyricsFor || isDestroyed) return@post
                    val l = r.getOrNull()?.lyrics
                    val file = r.getOrNull()?.file
                    if (file == FileCheck.SIGNED_OUT && ma != null) prefs.edit().remove("ma-token").apply()   // expired: the start screen offers it again
                    words.lyrics = l
                    setText(wordsNote, when {
                        r.isFailure -> getString(R.string.lyrics_offline)
                        l == null -> getString(R.string.lyrics_none)
                        file == FileCheck.SIGNED_OUT -> getString(R.string.lyrics_sign_in)
                        file == FileCheck.UNREACHABLE -> getString(R.string.lyrics_online_only)
                        !l.timed -> getString(R.string.lyrics_untimed)
                        else -> ""
                    })
                    if (file != null && l != null) main.postDelayed({ if (key == lyricsFor && l.timed) { setText(wordsNote, ""); wordsNote.visibility = View.GONE } }, 8000)
                    if (r.isFailure) main.postDelayed({ if (key == lyricsFor) lyricsFor = "" }, 10_000)   // the next change tries again
                    updateLyrics(Engine.playing || Engine.paused)
                }
            }.start()
        }
        words.visibility = if (words.lyrics != null) View.VISIBLE else View.GONE
        words.invalidate()
        wordsNote.visibility = if (wordsNote.text.isEmpty()) View.GONE else View.VISIBLE
        viz.dim = words.lyrics != null
    }

    private fun toggleLyrics() {
        lyricsOn = !lyricsOn
        prefs.edit().putBoolean("lyrics", lyricsOn).apply()
        if (lyricsOn && words.lyrics == null) lyricsFor = ""       // switching on again searches again
        updateLyrics(Engine.playing || Engine.paused)
        showKeys()
    }

    /** What the remote does: a few seconds after a start or a key, all the time while paused. */
    private val hideKeys = Runnable { if (!Engine.paused) keys.visibility = View.GONE }
    private fun showKeys() {
        keys.text = getString(R.string.keys, getString(if (Engine.playing) R.string.key_pause else R.string.key_play),
            getString(if (lyricsOn) R.string.key_lyrics_off else R.string.key_lyrics))
        keys.visibility = View.VISIBLE
        main.removeCallbacks(hideKeys); main.postDelayed(hideKeys, 6000)
    }

    private fun playPause() {
        if (!Engine.playing) return Engine.command("play")
        Engine.pausing = true
        Engine.command("pause")
        main.postDelayed({ Engine.pausing = false; Engine.changed() }, 3000)   // from then on only the server's word counts
    }

    private fun setText(v: TextView, s: String) { if (v.text.toString() != s) v.text = s }

    private val statsTick = object : Runnable {
        override fun run() {
            if (stats.visibility == View.VISIBLE) stats.text = statsText()
            main.postDelayed(this, 1000)
        }
    }

    private fun statsText(): String {
        val s = viz.stats; val a = Engine.audio.sync
        return getString(R.string.stats, String.format(Locale.ROOT, "%.0f", s.fps), s.missed, s.frames, s.worstMs, a.underruns,
            String.format(Locale.ROOT, "%.2f", a.errorUs / 1000), String.format(Locale.ROOT, "%.1f", Engine.queue.bufferedMs / 1000f),
            getString(if (Engine.timeline.serverBeats) R.string.beat_server else R.string.beat_local), viz.offsetMs, s.size, BuildConfig.VERSION_NAME)
    }

    override fun onKeyDown(code: Int, e: KeyEvent): Boolean {
        when (code) {
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> if (e.repeatCount == 0) playPause()
            KeyEvent.KEYCODE_MEDIA_PLAY -> Engine.command("play")
            KeyEvent.KEYCODE_MEDIA_PAUSE -> if (Engine.playing) playPause()
            KeyEvent.KEYCODE_MEDIA_STOP -> Engine.command("stop")
            KeyEvent.KEYCODE_MEDIA_NEXT -> Engine.command("next")
            KeyEvent.KEYCODE_MEDIA_PREVIOUS -> Engine.command("previous")
            else -> {
                if (!Engine.playing && !Engine.paused) return super.onKeyDown(code, e)
                when (code) {
                    KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> if (e.repeatCount == 0) playPause()
                    KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_CAPTIONS -> if (e.repeatCount == 0) toggleLyrics()
                    KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_INFO -> if (e.repeatCount == 0) {
                        stats.text = statsText()
                        stats.visibility = if (stats.visibility == View.VISIBLE) View.GONE else View.VISIBLE
                    }
                    KeyEvent.KEYCODE_DPAD_LEFT -> shift(-10)
                    KeyEvent.KEYCODE_DPAD_RIGHT -> shift(10)
                    else -> return super.onKeyDown(code, e)
                }
            }
        }
        return true
    }

    private val hideHint = Runnable { hint.visibility = View.GONE }
    private fun shift(ms: Int) {
        viz.offsetMs = (viz.offsetMs + ms).coerceIn(-300, 300)
        prefs.edit().putInt("picture", viz.offsetMs).apply()
        hint.text = getString(R.string.offset, viz.offsetMs); hint.visibility = View.VISIBLE
        main.removeCallbacks(hideHint); main.postDelayed(hideHint, 1500)
    }

    private fun askAddress() {
        val input = EditText(this).apply {
            setSingleLine(); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            imeOptions = EditorInfo.IME_ACTION_DONE; hint = getString(R.string.address_hint); setText(prefs.getString("address", ""))
        }
        fun save() {
            prefs.edit().putString("address", input.text.toString().trim()).commit()
            PlayerService.start(this, PlayerService.ACTION_ADDRESS)
        }
        val d = AlertDialog.Builder(this).setTitle(R.string.address).setView(input)
            .setPositiveButton(R.string.save) { _, _ -> save() }.setNegativeButton(android.R.string.cancel, null).create()
        input.setOnEditorActionListener { _, _, _ -> save(); d.dismiss(); true }
        d.show()
        input.requestFocus()
    }

    /** For the lyrics inside the music files: only Music Assistant can read those, and it wants to know who asks. */
    private fun askSignIn() {
        fun field(label: Int, type: Int, action: Int) = EditText(this).apply {
            setSingleLine(); inputType = InputType.TYPE_CLASS_TEXT or type; imeOptions = action; hint = getString(label)
        }
        val user = field(R.string.sign_in_user, InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS, EditorInfo.IME_ACTION_NEXT)
        val secret = field(R.string.sign_in_secret, InputType.TYPE_TEXT_VARIATION_PASSWORD, EditorInfo.IME_ACTION_DONE)
        val where = field(R.string.sign_in_address, InputType.TYPE_TEXT_VARIATION_URI, EditorInfo.IME_ACTION_DONE)
        val host = Engine.host
        where.setText(prefs.getString("ma-base", null)?.takeIf { prefs.getString("ma-host", null) == host } ?: "$host:8095")
        val note = text(15f, false).apply { setText(R.string.sign_in_why) }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(24), dp(8), dp(24), 0)
            for (v in listOf(note, user, secret, where)) addView(v)
        }
        val d = AlertDialog.Builder(this).setTitle(R.string.sign_in).setView(box)
            .setPositiveButton(R.string.sign_in_ok, null).setNegativeButton(android.R.string.cancel, null).create()
        var busy = false
        fun send() {
            if (busy) return
            if (secret.text.isEmpty()) { secret.requestFocus(); return }
            busy = true; note.setText(R.string.sign_in_busy)
            val base = MusicAssistant.base(where.text.toString()); val name = user.text.toString(); val word = secret.text.toString()
            Thread {
                val r = runCatching { MusicAssistant.signIn(http, base, name, word) }
                main.post {
                    busy = false
                    r.onSuccess {
                        prefs.edit().putString("ma-token", it).putString("ma-base", base).putString("ma-host", host).apply()
                        if (!isDestroyed) { d.dismiss(); lyricsFor = ""; update(); Toast.makeText(this, R.string.sign_in_done, Toast.LENGTH_LONG).show() }
                    }.onFailure { note.setText(if (it is SignInException) R.string.sign_in_wrong else R.string.sign_in_unreachable) }
                }
            }.start()
        }
        for (f in listOf(secret, where)) f.setOnEditorActionListener { _, _, _ -> send(); true }
        d.show()
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener { send() }     // stays open until it worked
        user.requestFocus()
    }

    private fun openOverlaySetting() {
        val i = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName"))
        runCatching { startActivity(i) }.recoverCatching { startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)) }
            .onFailure { Toast.makeText(this, R.string.allow_open_missing, Toast.LENGTH_LONG).show() }
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
    private fun text(size: Float, bold: Boolean) = TextView(this).apply {
        textSize = size; setTextColor(0xFFF2F4F5.toInt()); typeface = Typeface.create("sans-serif", if (bold) Typeface.BOLD else Typeface.NORMAL)
        setShadowLayer(10f, 0f, 2f, 0x80000000.toInt())
    }
    private fun pill(label: Int, run: () -> Unit) = Button(this).apply {
        setText(label); isAllCaps = false; textSize = 18f; stateListAnimator = null; setPadding(dp(26), dp(10), dp(26), dp(10))
        fun look(f: Boolean) {
            setTextColor(if (f) 0xFF1B2327.toInt() else 0xFFF2F4F5.toInt())
            background = GradientDrawable().apply { cornerRadius = dp(40).toFloat(); setColor(if (f) 0xFFFF9F1C.toInt() else 0x803F4B53.toInt()) }
        }
        look(false); setOnFocusChangeListener { _, f -> look(f) }; setOnClickListener { run() }
    }
}
