package tv.mace.app

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTimestamp
import android.media.AudioTrack
import android.os.Process
import tv.mace.core.CHANNELS
import tv.mace.core.PcmQueue
import tv.mace.core.RATE
import tv.mace.core.SyncWriter
import kotlin.math.abs
import kotlin.math.max

/** Plays the queue on its own high-priority thread, every frame at its server timestamp. */
class AudioOut(queue: PcmQueue, toLocalUs: (Long) -> Long) {
    val sync = SyncWriter(queue, toLocalUs)
    /** Software volume 0..1; 1 when the TV's own volume is used. */
    @Volatile var gain = 1f
    @Volatile private var running: Thread? = null

    @Synchronized fun start() {
        if (running != null) return
        sync.reset()
        running = Thread({ loop() }, "audio-out").also { it.start() }
    }

    @Synchronized fun stop() {
        val t = running ?: return
        running = null
        t.join(1000)
    }

    private fun build(): AudioTrack {
        val min = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_16BIT)
        return AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
            .setBufferSizeInBytes(max(min * 2, RATE / 4 * CHANNELS * 2))   // at least 250 ms against hiccups
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
    }

    private fun loop() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        val me = Thread.currentThread()
        while (running === me) {
            val track = try { build() } catch (e: Exception) { Thread.sleep(500); continue }
            try { play(track, me) } catch (e: IllegalStateException) { Thread.sleep(200) } finally {
                runCatching { track.pause(); track.flush() }
                track.release()
            }
        }
    }

    private fun play(track: AudioTrack, me: Thread) {
        val block = ShortArray(BLOCK * CHANNELS)
        val stamp = AudioTimestamp()
        var written = 0L
        var zero = Double.NaN          // local µs at which frame 0 was (or would have been) heard
        var odd = 0
        var exact = false
        var g = gain
        sync.reset()
        track.play()
        val started = System.nanoTime()
        var n = 0
        while (running === me) {
            if (n++ % 5 == 0) {
                if (track.getTimestamp(stamp) && stamp.framePosition > 0) {
                    val z = stamp.nanoTime / 1000.0 - stamp.framePosition * 1e6 / RATE
                    if (!exact || zero.isNaN()) { zero = z; exact = true; odd = 0 }
                    else if (abs(z - zero) > 5000) { if (++odd >= 4) { zero = z; odd = 0 } }
                    else { zero += (z - zero) * 0.1; odd = 0 }
                } else if (!exact && System.nanoTime() - started > 600_000_000L) {
                    // no timestamps on this device: use the play head, without the unknown part behind it
                    val head = track.playbackHeadPosition.toLong() and 0xffffffffL
                    val z = System.nanoTime() / 1000.0 - head * 1e6 / RATE
                    zero = if (zero.isNaN()) z else zero + (z - zero) * 0.02
                }
            }
            if (zero.isNaN()) block.fill(0)
            else sync.fill(block, BLOCK, (zero + written * 1e6 / RATE).toLong())
            val target = gain
            if (g != 1f || target != 1f) for (i in 0 until BLOCK) {
                g += (target - g) * 0.004f
                if (abs(target - g) < 0.0005f) g = target
                for (c in 0 until CHANNELS) block[i * CHANNELS + c] = (block[i * CHANNELS + c] * g).toInt().toShort()
            }
            val r = track.write(block, 0, block.size)
            if (r < 0) return           // output gone (HDMI, Bluetooth …): build a new one
            written += r / CHANNELS
        }
    }

    private companion object { const val BLOCK = 480 }
}
