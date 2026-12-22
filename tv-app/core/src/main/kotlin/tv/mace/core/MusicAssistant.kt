package tv.mace.core

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.IOException

/** Music Assistant does not know this token (any more), or refused name and password. */
class SignInException(message: String) : IOException(message)

/**
 * The few commands of Music Assistant's own API (`POST /api`, port 8095) the TV needs for the lyrics in the
 * music files. Sendspin, the connection the music comes over, carries no lyrics.
 */
class MusicAssistant(private val http: OkHttpClient, base: String, private val token: String?) {
    private val url: HttpUrl = "$base/api".toHttpUrlOrNull() ?: throw IOException("bad address")

    /**
     * Lyrics of the song that plays now. Music Assistant looks into the file first (tag or .lrc next to it) and
     * asks its own lyrics services only if there is nothing. null = no lyrics anywhere.
     * Throws [SignInException], or IOException when the answer is not known.
     */
    fun lyrics(title: String): Lyrics? {
        val track = playing(title) ?: throw IOException("song not in a queue")
        val r = call("metadata/get_track_lyrics", JSONObject().put("track", track)) as? JSONArray ?: return null
        val plain = if (r.isNull(0)) "" else r.optString(0).trim()
        val lines = if (r.isNull(1)) emptyList() else Lyrics.parseLrc(r.optString(1))
        return if (lines.isEmpty() && plain.isEmpty()) null else Lyrics(lines, plain)
    }

    /** The playing song is found by its title: the TV's queue may belong to a group or carry another id. */
    private fun playing(title: String): JSONObject? {
        val queues = call("player_queues/all") as? JSONArray ?: return null
        return (0 until queues.length()).map(queues::getJSONObject)
            .sortedByDescending { it.optString("state") == "playing" }
            .mapNotNull { it.optJSONObject("current_item")?.optJSONObject("media_item") }
            .firstOrNull { it.optString("media_type") == "track" && titleOf(it) == title.trim() }
    }

    private fun titleOf(track: JSONObject): String {
        val version = if (track.isNull("version")) "" else track.optString("version")
        return (track.optString("name") + if (version.isEmpty()) "" else " ($version)").trim()
    }

    private fun call(command: String, args: JSONObject = JSONObject()): Any? {
        val body = JSONObject().put("message_id", "tv").put("command", command).put("args", args)
        val req = Request.Builder().url(url).post(body.toString().toRequestBody(JSON))
            .apply { if (token != null) header("Authorization", "Bearer $token") }.build()
        http.newCall(req).execute().use { r ->
            val text = r.body!!.string()
            if (r.code == 401 || r.code == 403) throw SignInException("HTTP ${r.code}")
            if (!r.isSuccessful) throw IOException("HTTP ${r.code}")
            return try { JSONTokener(text).nextValue() } catch (e: org.json.JSONException) { throw IOException("not Music Assistant", e) }
        }
    }

    companion object {
        private val JSON = "application/json".toMediaType()

        /** "nas", "192.168.178.20:8095" or a full http(s) address → "http://nas:8095". */
        fun base(address: String): String {
            val t = address.trim().trimEnd('/')
            if (t.startsWith("https://", true)) return t
            val host = t.substringAfter("://")
            return "http://" + if (host.substringAfterLast(']').contains(':')) host else "$host:8095"
        }

        /**
         * Returns a token for this TV that lasts a year; the password itself is not kept anywhere.
         * Without a [user], [secret] is taken as a token made in Music Assistant's profile.
         */
        fun signIn(http: OkHttpClient, base: String, user: String, secret: String): String {
            if (user.isBlank()) return secret.trim().also { MusicAssistant(http, base, it).call("player_queues/all") }
            val r = MusicAssistant(http, base, null)
                .call("auth/login", JSONObject().put("username", user.trim()).put("password", secret).put("device_name", NAME)) as? JSONObject
            if (r?.optBoolean("success") != true) throw SignInException("refused")
            val session = MusicAssistant(http, base, r.getString("access_token"))
            val token = session.call("auth/token/create", JSONObject().put("name", NAME)) as? String ?: throw IOException("no token")
            runCatching { session.call("auth/logout") }     // the token above stays valid
            return token
        }

        private const val NAME = "Mace Music TV"
    }
}

/** What to show for a song and whether its file could be looked at. */
class SongLyrics(val lyrics: Lyrics?, val file: FileCheck)
enum class FileCheck { DONE, SIGNED_OUT, UNREACHABLE }

/**
 * The lyrics of the music file come first. [online] is asked only when Music Assistant has none, or when it
 * cannot be asked at all ([ma] null = not signed in). Throws IOException when no source could answer.
 */
fun findLyrics(ma: MusicAssistant?, online: LyricsFinder, title: String, artist: String, durationMs: Long, waitMs: Long = 1000): SongLyrics {
    var check = FileCheck.SIGNED_OUT
    if (ma != null) for (attempt in 1..3) {
        try {
            ma.lyrics(title)?.let { return SongLyrics(it, FileCheck.DONE) }
            check = FileCheck.DONE
            break
        } catch (e: SignInException) {
            check = FileCheck.SIGNED_OUT
            break
        } catch (e: IOException) {
            check = FileCheck.UNREACHABLE               // also right after a song change, when the queue is a moment behind
            if (attempt < 3) Thread.sleep(waitMs)
        }
    }
    return SongLyrics(online.find(title, artist, durationMs), check)
}
