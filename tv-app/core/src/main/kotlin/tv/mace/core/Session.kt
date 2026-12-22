package tv.mace.core

import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

class TrackInfo(
    val title: String, val artist: String, val album: String,
    val atServerUs: Long, val progressMs: Long, val durationMs: Long, val speed: Int,
)

/** Cover colours as 0xRRGGBB, null = not known. */
class TrackColors(val primary: Int?, val accent: Int?, val background: Int?)

/** What the session needs from and tells the app. Called on network threads. */
interface SessionHost {
    fun nowUs(): Long
    val name: String
    val product: String
    val maker: String
    val version: String
    var volume: Int
    var muted: Boolean
    var outputDelayMs: Int

    /** Connected and accepted; false = connected, but the server has not activated the player. */
    fun onReady(serverName: String, active: Boolean)
    fun onClosed(reason: String)
    fun onStream(on: Boolean)
    fun onAudio(chunk: PcmChunk)
    /** [fromServerUs] null = drop everything. */
    fun onClear(fromServerUs: Long?)
    fun onTrack(track: TrackInfo?)
    fun onColors(colors: TrackColors?)
    /** Encoded image, or null for "no cover". */
    fun onCover(image: ByteArray?)
    fun onBeat(ts: Long, downbeat: Boolean)
    fun onBeatsAvailable(on: Boolean)
    fun onBeatsClear(fromServerUs: Long?)
    fun onRename(name: String)
}

/**
 * One connection to a Sendspin server (Music Assistant 2.11 or newer), spec 1.0.0-rc2:
 * Noise handshake, clock sync, player, metadata, artwork, colour, controller and beat events.
 * Audio is requested as 48 kHz / 16 bit PCM only, so the server resamples and nothing is decoded here.
 */
class Session(
    private val http: OkHttpClient,
    private val url: String,
    private val identity: Identity,
    private val host: SessionHost,
    val clock: TimeFilter = TimeFilter(),
) : WebSocketListener() {
    private enum class Phase { INIT, HANDSHAKE, HELLO, READY, CLOSED }

    private val timer: ScheduledExecutorService =
        Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "sendspin-timer").apply { isDaemon = true } }
    private val lock = Any()
    private var phase = Phase.INIT
    private var ws: WebSocket? = null
    private var clientInit = ""
    private var serverInit = ""
    private var serverPub = ByteArray(0)
    private var noise: NoiseTransport? = null
    private var serverName = ""
    private var roles: Set<String> = emptySet()
    private var playback = false
    private var stateSent = false
    private var streaming = false
    private var visualizing = false
    private var controls: Set<String> = emptySet()

    private var fragType = -1
    private val frag = java.io.ByteArrayOutputStream()

    private var burstLeft = 0
    private var burstBest: LongArray? = null
    private var burstBestError = Long.MAX_VALUE
    private var bursts = 0
    private var burstSent = 0L
    private var burstTimeout: ScheduledFuture<*>? = null

    private var artTotal = -1L
    private var artTs = 0L
    private val art = java.io.ByteArrayOutputStream()
    private val pending = HashMap<String, ScheduledFuture<*>>()

    fun open() {
        ws = http.newWebSocket(Request.Builder().url(url).build(), this)
        timer.schedule({ synchronized(lock) { if (phase != Phase.READY) fail("timeout") } }, 30, TimeUnit.SECONDS)
    }

    // ── sending ─────────────────────────────────────────────────────────────

    private fun json(type: String, payload: JSONObject) = JSONObject().put("type", type).put("payload", payload).toString()

    private fun send(type: String, payload: JSONObject = JSONObject()) {
        synchronized(lock) {
            val n = noise ?: return
            ws?.send(n.encrypt(byteArrayOf(0) + json(type, payload).toByteArray()).toByteString())
        }
    }

    /** Playback command for the group (TV remote), only when the server offers it. */
    fun command(name: String): Boolean {
        synchronized(lock) { if (name !in controls) return false }
        send("client/command", JSONObject().put("controller", JSONObject().put("command", name)))
        return true
    }

    /** The TV does something else (another app took the sound): stop here, stay selectable. */
    fun leave() { if (synchronized(lock) { stateSent }) send("client/leave") }

    fun close(reason: String) {
        synchronized(lock) {
            if (phase == Phase.READY) send("client/goodbye", JSONObject().put("reason", reason))
            shutdown(reason)
        }
    }

    private fun fail(reason: String) { synchronized(lock) { shutdown(reason) } }

    private fun shutdown(reason: String) {
        if (phase == Phase.CLOSED) return
        phase = Phase.CLOSED
        timer.shutdownNow()
        ws?.close(1000, null)
        val wasStreaming = streaming
        streaming = false
        if (wasStreaming) host.onStream(false)
        host.onClosed(reason)
    }

    /** Volume, mute or delay changed on the TV: tell the server. */
    fun sendState() {
        synchronized(lock) {
            if (!stateSent) return
            val p = JSONObject().put("available", true)
            p.put("client", JSONObject().put("supported_commands", JSONArray().put("set_name")).put("name", host.name))
            if ("player@v1" in roles) p.put("player", playerState())
            if ("artwork@v1" in roles) p.put("artwork", JSONObject().put("channels", JSONArray().put(
                JSONObject().put("source", "album").put("format", "jpeg").put("width", 512).put("height", 512))))
            // only the beat grid: spectrum and bass hits are computed here from the played samples
            if ("visualizer@v1" in roles) p.put("visualizer", JSONObject().put("types", JSONArray().put("beat")).put("rate_max", 1))
            send("client/state", p)
        }
    }

    private fun playerState() = JSONObject()
        .put("volume", host.volume).put("muted", host.muted)
        .put("output_delay_ms", host.outputDelayMs)
        .put("required_lead_time_ms", 700).put("min_buffer_ms", 700)
        .put("supported_commands", JSONArray(listOf("volume", "mute", "set_output_delay")))

    private fun hello() = JSONObject()
        .put("name", host.name)
        .put("device_info", JSONObject().put("product_name", host.product).put("manufacturer", host.maker).put("software_version", host.version))
        .put("supported_roles", JSONArray(ROLES))
        .put("player@v1_support", JSONObject()
            .put("supported_formats", JSONArray().put(JSONObject()
                .put("codec", "pcm").put("channels", CHANNELS).put("sample_rate", RATE).put("bit_depth", 16)))
            .put("buffer_capacity", 5_000_000))
        .put("visualizer@v1_support", JSONObject().put("buffer_capacity", 16_384))
        // guest access: Music Assistant lets such a player play without a pairing step
        .put("supported_pair_methods", JSONObject())
        .put("unpaired_access", JSONObject().put("enabled", true))

    // ── receiving ───────────────────────────────────────────────────────────

    override fun onOpen(webSocket: WebSocket, response: Response) {
        synchronized(lock) {
            clientInit = json("client/init", JSONObject().put("client_id", identity.id).put("version", 1).put("suite", NoiseResponder.SUITE))
            webSocket.send(clientInit)
        }
    }

    override fun onMessage(webSocket: WebSocket, text: String) = guard {
        val m = JSONObject(text)
        val p = m.getJSONObject("payload")
        when (m.getString("type")) {
            "server/init" -> {
                check(phase == Phase.INIT) { "unexpected server/init" }
                check(p.getInt("version") == 1) { "unsupported version" }
                serverInit = text
                serverPub = unb64url(p.getString("server_id"))
                phase = Phase.HANDSHAKE
            }
            "noise/handshake" -> {
                check(phase == Phase.HANDSHAKE) { "unexpected handshake" }
                val (reply, transport) = handshake((clientInit + serverInit).toByteArray(), p, initial = true)
                webSocket.send(json("noise/handshake", JSONObject().put("data", reply)))
                noise = transport
                phase = Phase.HELLO
            }
            "server/error" -> error("server refused: ${p.optString("reason")}")
            else -> error("cleartext after handshake")
        }
    }

    private fun handshake(prologue: ByteArray, p: JSONObject, initial: Boolean): Pair<String, NoiseTransport> {
        val r = NoiseResponder(identity, serverPub, prologue)
        val inner = JSONObject(String(r.readMessage1(unb64url(p.getString("data")))))
        // Only the published Sentinel key exists here (no pairing). A server that remembers another
        // key gets the Sentinel answer on the first handshake and sees that its record is stale.
        check(initial || inner.getString("psk_id") == Psk.id(Psk.SENTINEL)) { "unknown key" }
        val (msg, transport) = r.writeMessage2(Psk.SENTINEL, "{}".toByteArray())
        return b64url(msg) to transport
    }

    override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
        val arrival = host.nowUs()
        guard {
            val plain = checkNotNull(noise) { "binary before handshake" }.decrypt(bytes.toByteArray())
            check(plain.isNotEmpty()) { "empty message" }
            if (plain[0].toInt() == 1) fragment(plain, arrival)
            else {
                check(fragType < 0) { "fragment sequence" }
                dispatch(plain[0].toInt() and 0xff, plain, 1, arrival)
            }
        }
    }

    private fun fragment(b: ByteArray, arrival: Long) {
        val flags = b[1].toInt()
        val first = flags and 2 != 0
        check(first == (fragType < 0)) { "fragment sequence" }
        if (first) { fragType = b[2].toInt() and 0xff; frag.reset() }
        val from = if (first) 3 else 2
        check(frag.size() < 16 * 1024 * 1024) { "message too large" }
        frag.write(b, from, b.size - from)
        if (flags and 1 != 0) {
            val t = fragType
            fragType = -1
            dispatch(t, frag.toByteArray(), 0, arrival)
        }
    }

    private fun dispatch(type: Int, b: ByteArray, off: Int, arrival: Long) {
        when (type) {
            0 -> message(JSONObject(String(b, off, b.size - off)), arrival)
            4 -> if (streaming) {
                check(b.size - off >= 12) { "short audio chunk" }
                val ts = ByteBuffer.wrap(b, off, 8).long
                val pcm = ShortArray((b.size - off - 12) / 4 * 2)
                ByteBuffer.wrap(b, off + 12, pcm.size * 2).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(pcm)
                host.onAudio(PcmChunk(ts, pcm))
            }
            8 -> artwork(b, off)
            17 -> if (visualizing) host.onBeat(ByteBuffer.wrap(b, off, 8).long, b[off + 8].toInt() and 1 != 0)
        }
    }

    private fun artwork(b: ByteArray, off: Int) {
        val flags = b[off].toInt()
        when {
            flags and 1 != 0 -> { artTotal = -1; art.reset() }
            flags and 2 != 0 -> {
                val bb = ByteBuffer.wrap(b, off + 1, 12)
                artTs = bb.long
                artTotal = bb.int.toLong() and 0xffffffffL
                art.reset()
                check(artTotal <= 8 * 1024 * 1024) { "cover too large" }
                if (artTotal == 0L) finishArt()
            }
            artTotal > 0 -> { art.write(b, off + 1, b.size - off - 1); if (art.size() >= artTotal) finishArt() }
        }
    }

    private fun finishArt() {
        val img = if (artTotal > 0) art.toByteArray() else null
        artTotal = -1
        at("artwork", artTs) { host.onCover(img) }
    }

    /** Applies [run] at server time [ts]; a newer update of the same kind replaces a waiting one. */
    private fun at(kind: String, ts: Long, run: () -> Unit) {
        pending.remove(kind)?.cancel(false)
        val wait = if (clock.count > 0) clock.toClient(ts) - host.nowUs() else 0
        if (wait <= 0) run()
        else pending[kind] = timer.schedule({ synchronized(lock) { if (phase != Phase.CLOSED) run() } }, wait, TimeUnit.MICROSECONDS)
    }

    private fun message(m: JSONObject, arrival: Long) {
        val p = m.optJSONObject("payload") ?: return
        when (m.optString("type")) {
            "noise/handshake" -> {   // key rotation inside the running connection
                val (reply, next) = handshake(checkNotNull(noise).hash, p, initial = false)
                send("noise/handshake", JSONObject().put("data", reply))
                noise = next
            }
            "server/hello" -> {
                serverName = p.optString("name", "Music Assistant")
                send("client/hello", hello())
            }
            "server/activate" -> activate(p)
            "server/time" -> time(p, arrival)
            "server/state" -> state(p)
            "server/command" -> command(p)
            "stream/start" -> {
                p.optJSONObject("player")?.let { f ->
                    if (!playback) return@let
                    check(f.getString("codec") == "pcm" && f.getInt("sample_rate") == RATE &&
                        f.getInt("channels") == CHANNELS && f.getInt("bit_depth") == 16) { "unexpected audio format" }
                    if (!streaming) { streaming = true; host.onStream(true) }
                }
                p.optJSONObject("visualizer")?.let { v ->
                    visualizing = true
                    val types = v.optJSONArray("types")
                    host.onBeatsAvailable((0 until (types?.length() ?: 0)).any { types!!.optString(it) == "beat" })
                }
            }
            "stream/clear" -> {
                val from = if (p.has("from_timestamp")) p.getLong("from_timestamp") else null
                if (targets(p, "player")) host.onClear(from)
                if (targets(p, "visualizer")) host.onBeatsClear(from)
            }
            "stream/end" -> {
                if (targets(p, "player") && streaming) { streaming = false; host.onStream(false) }
                if (targets(p, "visualizer")) { visualizing = false; host.onBeatsAvailable(false); host.onBeatsClear(null) }
            }
        }
    }

    private fun targets(p: JSONObject, role: String): Boolean {
        val r = p.optJSONArray("roles") ?: return true
        return (0 until r.length()).any { r.optString(it) == role }
    }

    private fun activate(p: JSONObject) {
        val acts = p.optJSONArray("activities") ?: JSONArray()
        playback = (0 until acts.length()).any { acts.optString(it) == "playback" }
        val before = roles
        p.optJSONArray("active_roles")?.let { a -> roles = (0 until a.length()).map { a.getString(it) }.toSet() }
        if (!ROLES.containsAll(roles)) {
            send("client/goodbye", JSONObject().put("reason", "unauthorized"))
            return shutdown("unexpected roles")
        }
        val first = phase != Phase.READY
        phase = Phase.READY
        if (first) burst()
        else if (roles.isNotEmpty() && roles != before) { if (clock.count > 0) stateSent = true; sendState() }
        if (first || roles.isEmpty() != before.isEmpty()) host.onReady(serverName, roles.isNotEmpty())
    }

    private fun state(p: JSONObject) {
        if (p.has("metadata")) {
            val o = p.optJSONObject("metadata")
            if (o == null) at("metadata", 0) { host.onTrack(null) }
            else at("metadata", o.optLong("timestamp")) {
                val pr = o.optJSONObject("progress")
                host.onTrack(TrackInfo(o.text("title"), o.text("artist"), o.text("album"), o.optLong("timestamp"),
                    pr?.optLong("track_progress") ?: 0, pr?.optLong("track_duration") ?: 0, pr?.optInt("playback_speed") ?: 0))
            }
        }
        if (p.has("color")) {
            val o = p.optJSONObject("color")
            if (o == null) at("color", 0) { host.onColors(null) }
            else at("color", o.optLong("timestamp")) { host.onColors(TrackColors(o.rgb("primary"), o.rgb("accent"), o.rgb("background_dark"))) }
        }
        p.optJSONObject("controller")?.optJSONArray("supported_commands")?.let { a ->
            controls = (0 until a.length()).map { a.optString(it) }.toSet()
        }
    }

    private fun JSONObject.text(k: String) = if (isNull(k)) "" else optString(k)
    private fun JSONObject.rgb(k: String): Int? =
        optJSONArray(k)?.takeIf { it.length() == 3 }?.let { (it.getInt(0) shl 16) or (it.getInt(1) shl 8) or it.getInt(2) }

    private fun command(p: JSONObject) {
        p.optJSONObject("client")?.let { c ->
            if (c.optString("command") == "set_name" && c.text("name").isNotBlank()) { host.onRename(c.getString("name")); sendState() }
        }
        val c = p.optJSONObject("player") ?: return
        when (c.optString("command")) {
            "volume" -> host.volume = c.getInt("volume").coerceIn(0, 100)
            "mute" -> host.muted = c.getBoolean("mute")
            "set_output_delay" -> host.outputDelayMs = c.getInt("output_delay_ms").coerceIn(0, 5000)
            else -> return
        }
        sendState()
    }

    // ── clock sync: bursts of 8, the measurement with the smallest error feeds the filter ───

    private fun burst() {
        burstLeft = BURST; burstBest = null; burstBestError = Long.MAX_VALUE
        ping()
    }

    private fun ping() {
        burstSent = host.nowUs()
        send("client/time", JSONObject().put("client_transmitted", burstSent))
        val sent = burstSent
        burstTimeout = timer.schedule({
            synchronized(lock) { if (phase == Phase.READY && burstLeft > 0 && burstSent == sent) { burstLeft = 0; later(1000) } }
        }, 2, TimeUnit.SECONDS)
    }

    private fun later(ms: Long) {
        if (phase != Phase.CLOSED) timer.schedule({ synchronized(lock) { if (phase == Phase.READY) burst() } }, ms, TimeUnit.MILLISECONDS)
    }

    private fun time(p: JSONObject, arrival: Long) {
        val t1 = p.getLong("client_transmitted")
        if (burstLeft == 0 || t1 != burstSent) return   // late reply of a burst that already ended
        burstTimeout?.cancel(false)
        val t2 = p.getLong("server_received"); val t3 = p.getLong("server_transmitted")
        val e = ((arrival - t1) - (t3 - t2)) / 2
        if (e in 1 until burstBestError) { burstBestError = e; burstBest = longArrayOf(t1, t2, t3, arrival) }
        if (--burstLeft > 0) return ping()
        burstBest?.let { clock.update(it[0], it[1], it[2], it[3]) }
        bursts++
        if (!stateSent && clock.count > 0 && roles.isNotEmpty()) { stateSent = true; sendState() }
        later(if (bursts < 6) 500 else 5000)
    }

    private inline fun guard(run: () -> Unit) {
        synchronized(lock) {
            if (phase == Phase.CLOSED) return
            try { run() } catch (e: Exception) { shutdown(e.message ?: e.javaClass.simpleName) }
        }
    }

    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) = fail("closed by server")
    override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = fail("closed by server")
    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = fail(t.message ?: t.javaClass.simpleName)

    companion object {
        private const val BURST = 8
        val ROLES = listOf("player@v1", "metadata@v1", "artwork@v1", "color@v1", "controller@v1", "visualizer@v1")

        fun client(): OkHttpClient = OkHttpClient.Builder()
            .pingInterval(10, TimeUnit.SECONDS)
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.SECONDS)
            .followRedirects(false)
            .build()
    }
}
