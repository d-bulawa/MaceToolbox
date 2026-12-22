package tv.mace.core

import com.sun.net.httpserver.HttpServer
import okhttp3.OkHttpClient
import org.json.JSONArray
import org.json.JSONObject
import java.net.InetSocketAddress
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Against a stand-in with the answers of Music Assistant 2.11.1 as read in its source, and a stand-in for lrclib. */
class MusicAssistantTest {
    private val http = OkHttpClient()
    private val asked = ArrayList<String>()
    private var words: List<String?> = listOf(null, null)
    private var behind = 0
    private var online = 0

    private fun track(name: String, version: String = "") = JSONObject().put("media_type", "track").put("name", name).put("version", version).put("item_id", "7")
    private fun queue(state: String, item: JSONObject?) =
        JSONObject().put("queue_id", "q").put("state", state).put("current_item", item?.let { JSONObject().put("media_item", it) } ?: JSONObject.NULL)

    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
        createContext("/api") { x ->
            val m = JSONObject(x.requestBody.reader().readText())
            val cmd = m.getString("command"); val args = m.getJSONObject("args")
            asked += cmd
            val who = x.requestHeaders.getFirst("Authorization")
            val answer: Any? = when {
                x.requestURI.path == "/api/search" -> null
                cmd == "auth/login" ->
                    if (args.getString("password") == "right") JSONObject().put("success", true).put("access_token", "short")
                    else JSONObject().put("success", false).put("error", "Invalid username or password")
                who == "Bearer short" && cmd == "auth/token/create" -> "long"
                who == "Bearer short" && cmd == "auth/logout" -> JSONObject.NULL
                who != "Bearer long" -> null
                cmd == "player_queues/all" -> JSONArray().put(queue("idle", null)).put(queue("paused", track("Song")))
                    .put(queue("playing", if (behind-- > 0) track("Before") else track("Song", "Soul")))
                cmd == "metadata/get_track_lyrics" -> { assertEquals("Soul", args.getJSONObject("track").getString("version")); JSONArray(words) }
                else -> null
            }
            val b = (if (answer is String) JSONObject.quote(answer) else answer ?: "no").toString().toByteArray()
            x.sendResponseHeaders(if (answer == null) 401 else 200, b.size.toLong()); x.responseBody.use { it.write(b) }
        }
        createContext("/api/search") { x ->
            online++
            val b = """[{"duration":180,"syncedLyrics":"[00:01.00]online","plainLyrics":"online"}]""".toByteArray()
            x.sendResponseHeaders(200, b.size.toLong()); x.responseBody.use { it.write(b) }
        }
        start()
    }
    private val base = "http://127.0.0.1:${server.address.port}"
    @AfterTest fun stop() = server.stop(0)

    private fun look(ma: MusicAssistant?) = findLyrics(ma, LyricsFinder(http, base), "Song (Soul)", "A", 180_000, 1)

    @Test fun signsInOnceAndKeepsNoPassword() {
        assertEquals("long", MusicAssistant.signIn(http, base, "me", "right"))
        assertEquals(listOf("auth/login", "auth/token/create", "auth/logout"), asked)
        assertFailsWith<SignInException> { MusicAssistant.signIn(http, base, "me", "wrong") }
        assertEquals("long", MusicAssistant.signIn(http, base, "", " long "))
        assertFailsWith<SignInException> { MusicAssistant.signIn(http, base, "", "other") }
    }

    @Test fun fileComesFirst() {
        val ma = MusicAssistant(http, base, "long")
        words = listOf("plain words", null)
        look(ma).let { assertEquals("plain words", it.lyrics?.plain); assertEquals(false, it.lyrics?.timed); assertEquals(FileCheck.DONE, it.file) }
        words = listOf("plain words", "[00:02.00]<00:02.00>from <00:02.50>file")
        assertEquals("from file", assertNotNull(look(ma).lyrics).lines[0].text)
        assertEquals(0, online)
    }

    @Test fun onlineOnlyWithoutLyricsInTheFile() {
        look(MusicAssistant(http, base, "long")).let { assertEquals("online", it.lyrics?.plain); assertEquals(FileCheck.DONE, it.file) }
        assertEquals(1, online)
        assertEquals(FileCheck.SIGNED_OUT, look(null).file)
        assertEquals(FileCheck.SIGNED_OUT, look(MusicAssistant(http, base, "expired")).file)
        look(MusicAssistant(http, "http://127.0.0.1:1", "long")).let { assertEquals("online", it.lyrics?.plain); assertEquals(FileCheck.UNREACHABLE, it.file) }
    }

    @Test fun waitsForTheQueueAfterASongChange() {
        words = listOf("plain words", null); behind = 1
        assertEquals("plain words", look(MusicAssistant(http, base, "long")).lyrics?.plain)
        assertEquals(0, online); assertEquals(2, asked.count { it == "player_queues/all" })
        assertNull(runCatching { MusicAssistant(http, base, "long").lyrics("Something Else") }.getOrNull())
    }

    @Test fun readsAddresses() {
        assertEquals("http://nas:8095", MusicAssistant.base(" nas "))
        assertEquals("http://1.2.3.4:80", MusicAssistant.base("http://1.2.3.4:80/"))
        assertEquals("http://[fe80::1]:8095", MusicAssistant.base("[fe80::1]"))
        assertEquals("https://ma.home", MusicAssistant.base("https://ma.home/"))
        assertTrue(runCatching { MusicAssistant(http, MusicAssistant.base("a b"), null) }.exceptionOrNull() is java.io.IOException)
    }
}
