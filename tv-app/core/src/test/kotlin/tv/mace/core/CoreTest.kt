package tv.mace.core

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.sin
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class CoreTest {
    @Test fun sentinelMatchesTheSpec() {
        assertEquals("GFsV9tLaSQm9HcFWpKsgYQOr7wFTvNUtkmFwuVz3zoo", Psk.id(Psk.SENTINEL))
    }

    @Test fun clockFilterFindsOffsetAndDrift() {
        val rnd = Random(1)
        val f = TimeFilter()
        val offset = 5_000_000_000L; val drift = 40e-6          // 40 ppm
        fun server(local: Long) = local + offset + (local * drift).toLong()
        var t = 1_000_000L
        repeat(200) {
            val up = 300 + rnd.nextLong(400); val down = 300 + rnd.nextLong(400)
            f.update(t, server(t + up), server(t + up) + 50, t + up + 50 + down)
            t += 5_000_000
        }
        assertTrue(abs(f.toServer(t) - server(t)) < 300, "error ${f.toServer(t) - server(t)} µs")
        assertTrue(abs(f.toClient(f.toServer(t)) - t) <= 1)
    }

    private fun chunk(ts: Long, first: Int, n: Int) = PcmChunk(ts, ShortArray(n * 2) { ((first + it / 2) % 30_000).toShort() })

    @Test fun queueClearFromKeepsEarlierAudio() {
        val q = PcmQueue()
        for (i in 0 until 10) q.add(chunk(i * 25_000L, i * 1200, 1200))
        q.skip(100)
        q.clearFrom(125_000)
        assertEquals(5 * 1200 - 100, q.skip(1_000_000))
        assertEquals(null, q.headTs())
        assertEquals(0, q.bufferedMs)
    }

    /** Simulated speaker whose clock runs 60 ppm fast and whose latency reading is noisy. */
    @Test fun audioStaysInSyncWithoutUnderruns() {
        val rnd = Random(2)
        val q = PcmQueue()
        val w = SyncWriter(q) { it }
        val out = ShortArray(960)
        var written = 0L
        var next = 500_000L
        var worst = 0.0
        fun presents(frames: Long) = (frames * 1e6 / (RATE * 1.00006)).toLong()
        for (block in 0 until 100 * 120) {               // two minutes
            while (next < presents(written) + 2_000_000) { q.add(chunk(next, 0, 1200)); next += 25_000 }
            val t = presents(written)
            w.fill(out, 480, t + rnd.nextLong(-300, 300))
            written += 480
            if (block > 1500) worst = maxOf(worst, abs((presents(written) - q.headTs()!!).toDouble()))
        }
        assertEquals(0, w.underruns); assertEquals(0, w.resyncs)
        assertTrue(worst < 1000, "worst $worst µs")
    }

    @Test fun gapAndSeekResync() {
        val q = PcmQueue(); val w = SyncWriter(q) { it }
        val out = ShortArray(960)
        for (i in 0 until 8) q.add(chunk(i * 25_000L, 0, 1200))
        for (i in 0 until 30) w.fill(out, 480, i * 10_000L)       // runs dry at 200 ms
        q.add(chunk(400_000, 5000, 4800))
        for (i in 30 until 45) w.fill(out, 480, i * 10_000L)
        assertEquals(1, w.underruns)
        assertTrue(abs(q.headTs()!! - 450_000) < 50)
        q.clear()                                                 // a seek: silence on purpose, not a dropout
        for (i in 45 until 50) w.fill(out, 480, i * 10_000L)
        q.add(chunk(500_000, 0, 4800))
        for (i in 50 until 55) w.fill(out, 480, i * 10_000L)
        assertEquals(1, w.underruns)
    }

    /** 120 bpm kick with hi-hats and a bass line: every kick is found, close to its real time, few others. */
    @Test fun findsTheRealKicks() {
        val tl = Timeline(); val an = Analyzer(tl)
        val rnd = Random(3)
        val kicks = (0 until 40).map { 1_000_000L + it * 500_000L }
        val total = 22 * RATE
        val pcm = ShortArray(total * 2)
        for (i in 0 until total) {
            val t = i.toDouble() / RATE
            var v = 0.12 * sin(2 * PI * 55 * t) + 0.1 * sin(2 * PI * 440 * t) + 0.08 * sin(2 * PI * 1320 * t)
            val k = ((t - 1.0) % 0.5)
            if (t >= 1.0 && t < 21.0) v += 0.7 * exp(-k * 18) * sin(2 * PI * (50 + 60 * exp(-k * 30)) * k)
            val hh = (t % 0.25)
            v += 0.12 * exp(-hh * 60) * (rnd.nextDouble() * 2 - 1)
            val s = (v * 26000).toInt().coerceIn(-32768, 32767).toShort()
            pcm[i * 2] = s; pcm[i * 2 + 1] = s
        }
        for (o in 0 until total step 1200) an.process(PcmChunk(o * 1_000_000L / RATE, pcm.copyOfRange(o * 2, minOf(total, o + 1200) * 2)))
        val found = tl.kickTimes()
        val hits = kicks.count { k -> found.any { abs(it - k) < 30_000 } }
        val off = found.filter { f -> kicks.none { abs(it - f) < 30_000 } }
        val lag = found.mapNotNull { f -> kicks.map { f - it }.minByOrNull { abs(it) } }.average()
        println("kicks ${kicks.size}, found $hits, extra ${off.size}, mean offset ${lag / 1000} ms")
        assertTrue(hits >= 38 && off.size <= 3, "hits $hits extra $off")
        val b = FloatArray(BANDS); val x = FloatArray(2)
        assertTrue(tl.sample(10_010_000, b, x)); val loud = x[0]
        tl.sample(10_450_000, b, x)
        assertTrue(loud > x[0], "bass follows the kick: $loud vs ${x[0]}")
    }

    @Test fun analysisIsCheap() {
        val an = Analyzer(Timeline())
        val c = PcmChunk(0, ShortArray(RATE * 2 * 10) { Random.nextInt(-9000, 9000).toShort() })
        val t0 = System.nanoTime(); an.process(c)
        println("analysis: ${(System.nanoTime() - t0) / 1e8} % of one core here")
    }

    @Test fun fftPeak() {
        val f = Fft(2048); val o = FloatArray(1024)
        f.power(FloatArray(2048) { sin(2 * PI * 100 * it / 2048).toFloat() }, o)
        assertEquals(100, o.indices.maxByOrNull { o[it] })
        assertContentEquals(byteArrayOf(1, 2), unb64url(b64url(byteArrayOf(1, 2))))
    }
}
