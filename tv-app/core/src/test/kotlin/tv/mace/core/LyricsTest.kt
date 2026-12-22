package tv.mace.core

import com.sun.net.httpserver.HttpServer
import okhttp3.OkHttpClient
import org.json.JSONArray
import org.json.JSONObject
import java.net.InetSocketAddress
import java.net.URLDecoder
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class LyricsTest {
    @Test fun readsLrcTimes() {
        val l = Lyrics.parseLrc("[ar:Someone]\n[00:12.50][01:02.5]Again\n[00:05.123]First\n[00:20]\nno time")
        assertEquals(listOf(5123L to "First", 12500L to "Again", 20000L to "", 62500L to "Again"), l.map { it.atMs to it.text })
    }

    @Test fun findsAndFillsTheLine() {
        val l = Lyrics(listOf(LyricLine(1000, "a"), LyricLine(3000, "b"), LyricLine(30_000, "c")), "")
        assertEquals(listOf(-1, 0, 0, 1, 2), listOf(999L, 1000L, 2999L, 3000L, 99_000L).map(l::indexAt))
        assertEquals(0f, l.fill(0, 1000)); assertEquals(1f, l.fill(0, 2800)); assertEquals(0.5f, l.fill(0, 1900), 0.001f)
        assertEquals(1f, l.fill(1, 10_200))      // a long pause does not stretch the line
        assertEquals(0f, l.fill(-1, 5))
    }

    @Test fun cleansTitleAndArtist() {
        assertEquals("Escapism", LyricsFinder.withoutBrackets("Escapism (1950s Soul) [Live]"))
        assertEquals("(I Can't)", LyricsFinder.withoutBrackets("(I Can't)"))
        assertEquals("A", LyricsFinder.mainArtist("A feat. B")); assertEquals("A", LyricsFinder.mainArtist("A/B"))
        assertEquals("Daft Punk", LyricsFinder.mainArtist("Daft Punk"))
    }

    private fun hit(sec: Int, synced: String?, plain: String?) =
        JSONObject().put("duration", sec).put("syncedLyrics", synced ?: JSONObject.NULL).put("plainLyrics", plain ?: JSONObject.NULL)

    private fun <T> server(answers: Map<String, List<JSONObject>>, run: (LyricsFinder, List<String>) -> T): T {
        val asked = ArrayList<String>()
        val s = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        s.createContext("/api/search") { x ->
            val q = x.requestURI.rawQuery.split("&").associate { it.substringBefore("=") to URLDecoder.decode(it.substringAfter("="), "UTF-8") }
            val key = "${q["track_name"]}|${q["artist_name"]}"; asked += key
            val b = JSONArray(answers[key].orEmpty()).toString().toByteArray()
            x.sendResponseHeaders(200, b.size.toLong()); x.responseBody.use { it.write(b) }
        }
        s.start()
        try { return run(LyricsFinder(OkHttpClient(), "http://127.0.0.1:${s.address.port}"), asked) } finally { s.stop(0) }
    }

    @Test fun takesTimesOnlyFromTheSameLength() {
        val songs = mapOf(
            "Song|A" to listOf(hit(200, "[00:01.00]long", "long"), hit(181, "[00:01.00]right", "right")),
            "Other (Slow)|A feat. B" to emptyList(),
            "Other|A" to listOf(hit(150, "[00:01.00]fast", "words\nmore")),
        )
        server(songs) { f, asked ->
            assertEquals("right", assertNotNull(f.find("Song", "A", 180_000)).lines[0].text)
            assertEquals(1, asked.size)
            val other = assertNotNull(f.find("Other (Slow)", "A feat. B", 200_000))   // another version: words, but no times
            assertFalse(other.timed); assertEquals("words\nmore", other.plain)
            assertNull(f.find("Nothing", "X", 1000))
            assertTrue(assertNotNull(f.find("Other", "A", 0)).timed)                   // length unknown
        }
    }
}
