package tv.mace.core

import kotlin.math.abs

/**
 * Fills output blocks so that every frame leaves the speaker at its server timestamp.
 * Large errors (start, seek, dropout) are fixed in one step with silence or a skip; clock drift
 * is corrected by dropping or repeating single frames, which is inaudible (spec: player/v1.md).
 */
class SyncWriter(private val queue: PcmQueue, private val toLocalUs: (Long) -> Long) {
    @Volatile var errorUs = 0.0; private set
    @Volatile var underruns = 0; private set
    @Volatile var resyncs = 0; private set
    @Volatile var synced = false; private set
    private var smooth = 0.0
    private var settle = 0
    private var starved = false
    private var sinceFix = 0

    fun reset() { synced = false; starved = false; smooth = 0.0; settle = 0 }
    fun clearStats() { underruns = 0; resyncs = 0 }

    /**
     * Fills [out] with [frames] frames. [presentUs] is the local time at which the first of them will
     * be heard. Returns the number of frames of real audio (0 = pure silence).
     */
    fun fill(out: ShortArray, frames: Int, presentUs: Long): Int {
        val head = queue.headTs()
        if (head == null) {
            out.fill(0, 0, frames * CHANNELS)
            if (synced) { synced = false; starved = !queue.cleared }
            return 0
        }
        val err = (presentUs - toLocalUs(head)).toDouble()   // > 0: we are late
        if (synced && abs(err - smooth) > JUMP_US && ++settle < 3) {
            // one odd reading of the audio clock: ignore it, a real jump persists
            return copy(out, 0, frames)
        }
        if (!synced || settle >= 3) return snap(out, frames, err)
        settle = 0
        smooth += (err - smooth) * 0.05
        errorUs = smooth
        sinceFix++
        val every = when { abs(smooth) < DEAD_US -> Int.MAX_VALUE; abs(smooth) < 1000 -> 10; else -> 1 }
        if (sinceFix < every || frames < 8) return copy(out, 0, frames)
        sinceFix = 0
        val half = frames / 2
        return if (smooth > 0) {
            val n = copy(out, 0, half)
            queue.skip(1)
            smooth -= FRAME_US
            n + copy(out, half, frames - half)
        } else {
            val n = copy(out, 0, half)
            for (c in 0 until CHANNELS) out[half * CHANNELS + c] = out[(half - 1) * CHANNELS + c]
            smooth += FRAME_US
            n + 1 + copy(out, half + 1, frames - half - 1)
        }
    }

    private fun snap(out: ShortArray, frames: Int, err: Double): Int {
        settle = 0
        if (err < 0) {
            val gap = (-err * RATE / 1e6).toLong()
            if (gap >= frames) { out.fill(0, 0, frames * CHANNELS); synced = false; return 0 }
            out.fill(0, 0, gap.toInt() * CHANNELS)
            return begin(copy(out, gap.toInt(), frames - gap.toInt()))
        }
        queue.skip((err * RATE / 1e6).toInt())
        if (queue.headTs() == null) { out.fill(0, 0, frames * CHANNELS); synced = false; return 0 }
        return begin(copy(out, 0, frames))
    }

    private fun begin(n: Int): Int {
        if (synced) resyncs++ else if (starved) underruns++
        synced = true; starved = false; smooth = 0.0; errorUs = 0.0
        return n
    }

    private fun copy(out: ShortArray, at: Int, frames: Int): Int {
        var done = 0
        while (done < frames) {
            val n = queue.read(out, at + done, frames - done)
            if (n == 0) { out.fill(0, (at + done) * CHANNELS, (at + frames) * CHANNELS); break }
            done += n
        }
        return done
    }

    private companion object {
        const val FRAME_US = 1e6 / RATE
        const val DEAD_US = 100.0
        const val JUMP_US = 5_000.0
    }
}
