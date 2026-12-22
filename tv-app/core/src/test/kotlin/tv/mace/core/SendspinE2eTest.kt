package tv.mace.core

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** Real connection to e2e/sendspin_server.py (the library inside Music Assistant). Runs only with SENDSPIN_E2E set. */
class SendspinE2eTest {
    @Test fun playsAgainstTheReferenceServer() {
        val addr = System.getenv("SENDSPIN_E2E").orEmpty()
        if (addr.isEmpty()) { println("SENDSPIN_E2E not set, skipped"); return }
        val queue = PcmQueue(); val timeline = Timeline(); val analyzer = Analyzer(timeline)
        val done = CountDownLatch(1)
        val starts = AtomicInteger(); val clears = AtomicInteger(); val beats = AtomicInteger()
        var track: TrackInfo? = null; var cover: ByteArray? = null; var colors: TrackColors? = null
        var reason = ""; var active = false; var beatsOn = false
        val host = object : SessionHost {
            override fun nowUs() = System.nanoTime() / 1000
            override var name = "Test TV"
            override val product = "Core test"; override val maker = "Mace"; override val version = "0"
            override var volume = 50; override var muted = false; override var outputDelayMs = 0
            override fun onReady(serverName: String, active_: Boolean) { println("ready $serverName active=$active_"); active = active_ }
            override fun onClosed(reason_: String) { println("closed: $reason_"); reason = reason_; done.countDown() }
            override fun onStream(on: Boolean) { println("stream $on"); if (on) starts.incrementAndGet() else { queue.clear() } }
            override fun onAudio(chunk: PcmChunk) { queue.add(chunk); analyzer.process(chunk) }
            override fun onClear(fromServerUs: Long?) { println("clear $fromServerUs"); clears.incrementAndGet(); if (fromServerUs == null) { queue.clear(); timeline.clear(); analyzer.reset() } else queue.clearFrom(fromServerUs) }
            override fun onTrack(t: TrackInfo?) { println("track ${t?.title}"); if (t != null) track = t }
            override fun onColors(c: TrackColors?) { if (c?.primary != null) colors = c }
            override fun onCover(image: ByteArray?) { println("cover ${image?.size}"); if (image != null) cover = image }
            override fun onBeat(ts: Long, downbeat: Boolean) { beats.incrementAndGet() }
            override fun onBeatsAvailable(on: Boolean) { println("beats $on"); if (on) beatsOn = true }
            override fun onBeatsClear(fromServerUs: Long?) {}
            override fun onRename(name: String) { this.name = name }
        }
        val s = Session(Session.client(), "ws://$addr/sendspin", Identity.generate(), host)
        val w = SyncWriter(queue, s.clock::toClient)
        s.open()
        // a speaker that follows the wall clock, fed 10 ms at a time with 100 ms of latency
        val out = ShortArray(960)
        var worst = 0.0; var audio = 0
        var t = host.nowUs() + 100_000
        var since = 0
        while (done.count > 0) {
            if (starts.get() > 0) {
                val before = w.resyncs
                val n = w.fill(out, 480, t)
                if (n == 480) { audio++; since++ } else since = 0
                if (w.resyncs != before) since = 0
                if (since > 300) worst = maxOf(worst, abs(w.errorUs))
            }
            t += 10_000
            val sleep = t - 100_000 - host.nowUs()
            if (sleep > 0) TimeUnit.MICROSECONDS.sleep(sleep)
        }
        println("audio ${audio / 100.0} s, worst sync error ${worst.toInt()} µs, underruns ${w.underruns}, kicks ${timeline.kickTimes().size}, beats ${beats.get()}, clock ±${s.clock.errorUs.toInt()} µs, colors ${colors?.primary}")
        assertEquals("closed by server", reason)
        assertTrue(active); assertEquals("Test Pattern", assertNotNull(track).title)
        assertTrue(assertNotNull(cover).size > 1000)
        assertEquals(37, host.volume)
        assertTrue(clears.get() >= 1)
        assertTrue(audio > 1000); assertEquals(0, w.underruns); assertTrue(worst < 1000)
        val gaps = timeline.kickTimes().zipWithNext { a, b -> b - a }
        assertTrue(gaps.count { abs(it - 500_000) < 15_000 } > gaps.size * 0.85, "kick gaps $gaps")
        if (System.getenv("SENDSPIN_BEATS") == "1") assertTrue(beatsOn && beats.get() > 20)
    }
}
