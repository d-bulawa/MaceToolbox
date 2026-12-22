package tv.mace.core

import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

class LyricLine(val atMs: Long, val text: String)

/** [lines] with times (karaoke) or, when nobody timed this version, only [plain]. */
class Lyrics(val lines: List<LyricLine>, val plain: String) {
    val timed get() = lines.isNotEmpty()

    /** Index of the line sung at [ms], -1 before the first one. */
    fun indexAt(ms: Long): Int {
        var lo = 0; var hi = lines.size
        while (lo < hi) { val m = (lo + hi) / 2; if (lines[m].atMs <= ms) lo = m + 1 else hi = m }
        return lo - 1
    }

    /** How much of line [i] is filled at [ms], 0..1: same curve as the karaoke view of Mace Music. */
    fun fill(i: Int, ms: Long): Float {
        val from = lines.getOrNull(i)?.atMs ?: return 0f
        val span = max(500L, min((lines.getOrNull(i + 1)?.atMs ?: (from + 4000)) - from, 8000L)) * 0.9f
        return ((ms - from) / span).coerceIn(0f, 1f)
    }

    companion object {
        private val STAMP = Regex("""\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?]""")
        private val TAG = Regex("""\[[^]]*]|<\d+:\d+(?:[.:]\d+)?>""")   // also the times of single words

        fun parseLrc(lrc: String): List<LyricLine> = lrc.lines().flatMap { row ->
            val text = row.replace(TAG, "").trim()
            STAMP.findAll(row).map { m ->
                val (min, sec, frac) = m.destructured
                LyricLine(min.toLong() * 60_000 + sec.toLong() * 1000 + frac.padEnd(3, '0').toLong(), text)
            }
        }.sortedBy { it.atMs }
    }
}

/**
 * Finds lyrics at lrclib.net for songs without lyrics of their own, the source Mace Music's lyrics editor uses. Only title and artist are sent.
 * Times are taken only from a version of the same length, otherwise the lines would run away from the song.
 */
class LyricsFinder(private val http: OkHttpClient, private val base: String = "https://lrclib.net") {
    private class Hit(val synced: String, val plain: String, val seconds: Double)

    /** null = nothing found. Throws IOException without a connection. */
    fun find(title: String, artist: String, durationMs: Long): Lyrics? {
        val tries = linkedSetOf(title.trim() to artist.trim(), withoutBrackets(title) to mainArtist(artist))
        val hits = ArrayList<Hit>()
        for ((t, a) in tries) {
            if (t.isEmpty()) continue
            hits += search(t, a)
            timed(hits, durationMs)?.let { return it }
        }
        val h = hits.firstOrNull { it.plain.isNotBlank() } ?: return null
        return Lyrics(emptyList(), h.plain.trim())
    }

    private fun timed(hits: List<Hit>, durationMs: Long): Lyrics? {
        val h = hits.filter { it.synced.isNotBlank() }.minByOrNull { abs(it.seconds - durationMs / 1000.0) } ?: return null
        if (durationMs > 0 && abs(h.seconds - durationMs / 1000.0) > 3) return null
        return Lyrics(Lyrics.parseLrc(h.synced).ifEmpty { return null }, h.plain)
    }

    private fun search(title: String, artist: String): List<Hit> {
        val url = "$base/api/search".toHttpUrl().newBuilder().addQueryParameter("track_name", title)
            .apply { if (artist.isNotEmpty()) addQueryParameter("artist_name", artist) }.build()
        http.newCall(Request.Builder().url(url).build()).execute().use { r ->
            if (!r.isSuccessful) throw java.io.IOException("HTTP ${r.code}")
            val a = JSONArray(r.body!!.string())
            return (0 until a.length()).map(a::getJSONObject).map { o ->
                fun text(k: String) = if (o.isNull(k)) "" else o.optString(k)
                Hit(text("syncedLyrics"), text("plainLyrics"), o.optDouble("duration", 0.0))
            }
        }
    }

    companion object {
        private val BRACKET = Regex("""\s*[(\[][^()\[\]]*[)\]]\s*$""")
        private val GUEST = Regex("""(\s*[,/;]|\s+(feat\.?|ft\.?|featuring)\b).*$""", RegexOption.IGNORE_CASE)

        /** "Song (Soul Version) [Live]" → "Song". */
        fun withoutBrackets(title: String): String {
            var s = title.trim()
            while (true) { val n = s.replace(BRACKET, ""); if (n == s || n.isBlank()) return s; s = n }
        }
        /** "Artist feat. Someone", "Artist/Someone" → "Artist". */
        fun mainArtist(artist: String) = artist.replace(GUEST, "").trim().ifEmpty { artist.trim() }
    }
}
