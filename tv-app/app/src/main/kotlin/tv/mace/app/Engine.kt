package tv.mace.app

import tv.mace.core.Analyzer
import tv.mace.core.PcmChunk
import tv.mace.core.PcmQueue
import tv.mace.core.Pulse
import tv.mace.core.TimeFilter
import tv.mace.core.Timeline
import tv.mace.core.TrackColors
import tv.mace.core.TrackInfo
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.LinkedBlockingQueue

/** State shared by the service (network, sound) and the screen. Lives as long as the process. */
object Engine {
    enum class Link { SEARCHING, NOT_FOUND, CONNECTING, WAITING, READY }

    val clock = TimeFilter()
    val queue = PcmQueue()
    val timeline = Timeline()
    val audio = AudioOut(queue) { clock.toClient(it) - outputDelayMs * 1000L }

    @Volatile var outputDelayMs = 0
    @Volatile var playing = false
    @Volatile var link = Link.SEARCHING
    @Volatile var server = ""
    /** Host the music comes from, without a port. */
    @Volatile var host = ""
    @Volatile var playerName = ""
    @Volatile var track: TrackInfo? = null
    @Volatile var colors: TrackColors? = null
    @Volatile var cover: ByteArray? = null
    @Volatile var coverId = 0
    @Volatile var screenVisible = false
    /** Something ran since the last idle screen: a track that stands still now is a pause, not an old entry. */
    @Volatile var resumable = false
    /** Pause was pressed here; the server's own word (speed 0) follows a moment later. */
    @Volatile var pausing = false
    val paused: Boolean get() = !playing && resumable && link == Link.READY && track.let { it != null && it.title.isNotBlank() && (it.speed == 0 || pausing) }

    /** Position in the track that is heard now, in ms. */
    fun positionMs(): Long {
        val t = track ?: return 0
        val p = t.progressMs + (heardAt(System.nanoTime() / 1000) - t.atServerUs) / 1000 * t.speed / 1000
        return p.coerceIn(0, if (t.durationMs > 0) t.durationMs else Long.MAX_VALUE)
    }

    /** Sends a playback command to Music Assistant; set by the service while connected. */
    @Volatile var command: (String) -> Unit = {}

    private val listeners = CopyOnWriteArraySet<() -> Unit>()
    fun listen(l: () -> Unit) { listeners += l }
    fun unlisten(l: () -> Unit) { listeners -= l }
    fun changed() { for (l in listeners) l() }

    // The analysis has its own low-priority thread: it runs seconds ahead and may never delay sound or picture.
    private class Job(val chunk: PcmChunk?, val clear: Boolean, val from: Long?)
    private val jobs = LinkedBlockingQueue<Job>()
    init {
        Thread({
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_DEFAULT + 2)
            val a = Analyzer(timeline)
            while (true) {
                val j = jobs.take()
                if (j.clear) { if (j.from == null) { timeline.clear(); a.reset() } else timeline.clearFrom(j.from) }
                j.chunk?.let(a::process)
            }
        }, "analysis").apply { isDaemon = true }.start()
    }

    fun add(c: PcmChunk) { queue.add(c); jobs.add(Job(c, false, null)) }
    fun clear(from: Long?) {
        if (from == null) { queue.clear(); jobs.clear() } else queue.clearFrom(from)
        jobs.add(Job(null, true, from))
    }
    fun beat(ts: Long, downbeat: Boolean) = timeline.addBeat(Pulse(ts, if (downbeat) 1f else 0.7f, downbeat))

    /** Server time of what is heard at local time [localUs]. */
    fun heardAt(localUs: Long): Long = clock.toServer(localUs + outputDelayMs * 1000L)
}
