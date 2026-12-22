package tv.mace.core

import java.util.ArrayDeque

const val RATE = 48_000
const val CHANNELS = 2

/** One decoded audio chunk: interleaved 16-bit stereo at 48 kHz, first frame due at [ts] (server µs). */
class PcmChunk(val ts: Long, val pcm: ShortArray) {
    val frames: Int get() = pcm.size / CHANNELS
    fun tsAt(frame: Int): Long = ts + frame * 1_000_000L / RATE
}

/** Jitter buffer between the network and the audio thread. */
class PcmQueue {
    private val q = ArrayDeque<PcmChunk>()
    private var pos = 0
    private var total = 0
    /** Empty because it was cleared (seek, new track), not because the network was too slow. */
    @get:Synchronized var cleared = false; private set

    @Synchronized fun add(c: PcmChunk) { if (c.frames > 0) { q.addLast(c); total += c.frames } }
    @Synchronized fun clear() { q.clear(); pos = 0; total = 0; cleared = true }

    /** Drops every chunk that starts at or after [from] (spec: `stream/clear` with `from_timestamp`). */
    @Synchronized fun clearFrom(from: Long) {
        while (q.isNotEmpty() && q.last().ts >= from) {
            val c = q.removeLast()
            total -= c.frames - if (q.isEmpty()) pos else 0
        }
        if (q.isEmpty()) { pos = 0; total = 0; cleared = true }
    }

    /** Server time of the next frame, or null when empty. */
    @Synchronized fun headTs(): Long? = q.peekFirst()?.tsAt(pos)
    @get:Synchronized val bufferedMs: Int get() = (total * 1000L / RATE).toInt()

    /** Copies up to [frames] frames that belong to one chunk; returns how many. */
    @Synchronized fun read(out: ShortArray, outFrame: Int, frames: Int): Int {
        val c = q.peekFirst() ?: return 0
        val n = minOf(frames, c.frames - pos)
        System.arraycopy(c.pcm, pos * CHANNELS, out, outFrame * CHANNELS, n * CHANNELS)
        advance(n)
        return n
    }

    @Synchronized fun skip(frames: Int): Int {
        var left = frames
        while (left > 0) {
            val c = q.peekFirst() ?: break
            val n = minOf(left, c.frames - pos)
            advance(n)
            left -= n
        }
        return frames - left
    }

    private fun advance(n: Int) {
        pos += n; total -= n; cleared = false
        if (pos >= q.peekFirst()!!.frames) { q.removeFirst(); pos = 0 }
    }
}
