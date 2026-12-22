package tv.mace.core

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

const val BANDS = 48

/** Real-input spectrum of [size] samples; no allocation per call. */
class Fft(private val size: Int) {
    private val cosT = FloatArray(size / 2) { cos(2 * PI * it / size).toFloat() }
    private val sinT = FloatArray(size / 2) { -sin(2 * PI * it / size).toFloat() }
    private val rev = IntArray(size).also { r ->
        val bits = Integer.numberOfTrailingZeros(size)
        for (i in 0 until size) r[i] = Integer.reverse(i) ushr (32 - bits)
    }
    private val re = FloatArray(size)
    private val im = FloatArray(size)

    fun power(input: FloatArray, out: FloatArray) {
        for (i in 0 until size) { re[rev[i]] = input[i]; im[i] = 0f }
        var len = 2
        while (len <= size) {
            val half = len / 2
            val step = size / len
            var i = 0
            while (i < size) {
                var k = 0
                for (j in i until i + half) {
                    val c = cosT[k]; val s = sinT[k]
                    val a = re[j + half]; val b = im[j + half]
                    val tr = a * c - b * s
                    val ti = a * s + b * c
                    re[j + half] = re[j] - tr; im[j + half] = im[j] - ti
                    re[j] += tr; im[j] += ti
                    k += step
                }
                i += len
            }
            len *= 2
        }
        for (i in out.indices) out[i] = re[i] * re[i] + im[i] * im[i]
    }
}

/** One beat to show: [ts] server µs, [strength] 0..1, [downbeat] first beat of a bar. */
class Pulse(val ts: Long, val strength: Float, val downbeat: Boolean)

/**
 * What the picture needs, stored by server time. The analysis writes seconds ahead of what is heard,
 * so the drawing thread only looks values up and never waits for a computation.
 */
class Timeline(private val capacity: Int = 4096) {
    private val ts = LongArray(capacity)
    private val bands = Array(capacity) { FloatArray(BANDS) }
    private val bass = FloatArray(capacity)
    private val level = FloatArray(capacity)
    private var start = 0
    private var size = 0
    private val kicks = java.util.ArrayDeque<Pulse>()
    private val beats = java.util.ArrayDeque<Pulse>()
    @Volatile var serverBeats = false

    private fun at(i: Int) = (start + i) % capacity

    @Synchronized fun put(t: Long, b: FloatArray, bassV: Float, levelV: Float) {
        if (size == capacity) { start = (start + 1) % capacity; size-- }
        val i = at(size++)
        ts[i] = t; b.copyInto(bands[i]); bass[i] = bassV; level[i] = levelV
    }

    @Synchronized fun addKick(p: Pulse) { kicks.addLast(p); if (kicks.size > 512) kicks.removeFirst() }
    @Synchronized fun addBeat(p: Pulse) { beats.addLast(p); if (beats.size > 2048) beats.removeFirst() }

    @Synchronized fun clear() { start = 0; size = 0; kicks.clear() }
    @Synchronized fun clearFrom(t: Long) {
        while (size > 0 && ts[at(size - 1)] >= t) size--
        while (kicks.isNotEmpty() && kicks.last().ts >= t) kicks.removeLast()
    }
    @Synchronized fun clearBeats(from: Long = Long.MIN_VALUE) { while (beats.isNotEmpty() && beats.last().ts >= from) beats.removeLast() }

    /** Interpolated values at server time [t]; false (and zeros) when nothing is known there. */
    @Synchronized fun sample(t: Long, out: FloatArray, extra: FloatArray): Boolean {
        var lo = 0; var hi = size - 1
        if (size < 2 || t < ts[at(0)] || t > ts[at(hi)]) { out.fill(0f); extra.fill(0f); return false }
        while (hi - lo > 1) { val m = (lo + hi) ushr 1; if (ts[at(m)] <= t) lo = m else hi = m }
        val a = at(lo); val b = at(hi)
        val gap = ts[b] - ts[a]
        val f = if (gap <= 0) 0f else (t - ts[a]).toFloat() / gap
        for (i in 0 until BANDS) out[i] = bands[a][i] + (bands[b][i] - bands[a][i]) * f
        extra[0] = bass[a] + (bass[b] - bass[a]) * f
        extra[1] = level[a] + (level[b] - level[a]) * f
        return true
    }

    /** Next pulse in `(from, to]`: Music Assistant's beat grid when it sends one, else the bass hits. */
    @Synchronized fun pulse(from: Long, to: Long): Pulse? {
        for (p in if (serverBeats && beats.isNotEmpty()) beats else kicks) if (p.ts in (from + 1)..to) return p
        return null
    }

    @Synchronized fun kickTimes(): List<Long> = kicks.map { it.ts }
}

/** Spectrum and bass hits of the very samples that are played, every 10 ms. */
class Analyzer(private val timeline: Timeline) {
    private val fft = Fft(N)
    private val window = FloatArray(N) { (0.5 - 0.5 * cos(2 * PI * it / (N - 1))).toFloat() }
    private val ring = FloatArray(N)
    private var ringPos = 0
    private var filled = 0
    private var hop = 0
    private var nextTs = Long.MIN_VALUE
    private val buf = FloatArray(N)
    private val pow = FloatArray(N / 2)
    private val out = FloatArray(BANDS)
    private val prevLow = FloatArray(LOW_BINS)
    private var peak = 1e-3f
    private val flux = FloatArray(HIST)
    private val fluxTs = LongArray(HIST)
    private var fluxN = 0L
    private var lastKick = Long.MIN_VALUE
    private val edges = IntArray(BANDS + 1).also { e ->
        for (i in 0..BANDS) e[i] = (40.0 * (14_000.0 / 40.0).pow(i.toDouble() / BANDS) * N / RATE).toInt()
        for (i in 1..BANDS) e[i] = max(e[i], e[i - 1] + 1)
    }

    fun reset() { filled = 0; hop = 0; nextTs = Long.MIN_VALUE; prevLow.fill(0f); fluxN = 0; lastKick = Long.MIN_VALUE }

    fun process(c: PcmChunk) {
        if (nextTs != Long.MIN_VALUE && kotlin.math.abs(c.ts - nextTs) > 50_000) reset()
        for (f in 0 until c.frames) {
            ring[ringPos] = (c.pcm[f * 2] + c.pcm[f * 2 + 1]) * (0.5f / 32768f)
            ringPos = (ringPos + 1) and (N - 1)
            if (filled < N) filled++
            if (++hop >= HOP && filled == N) { hop = 0; frame(c.tsAt(f) - N / 2 * 1_000_000L / RATE) }
        }
        nextTs = c.tsAt(c.frames)
    }

    private fun frame(ts: Long) {
        var sq = 0f
        for (i in 0 until N) { val v = ring[(ringPos + i) and (N - 1)]; sq += v * v; buf[i] = v * window[i] }
        fft.power(buf, pow)
        var top = 0f
        for (b in 0 until BANDS) {
            var m = 0f
            for (k in edges[b] until min(edges[b + 1], pow.size)) m = max(m, pow[k])
            // tilt: music falls off with about 3 dB per octave, lift it so all bars move
            val v = sqrt(m) * (1f + b * 0.09f)
            out[b] = v
            top = max(top, v)
        }
        // slow automatic gain: quiet tracks fill the picture too, dynamics inside a track stay
        peak = max(top, peak * 0.9985f).coerceAtLeast(0.5f)
        for (b in 0 until BANDS) out[b] = ((ln(out[b] / peak + 1e-4f) - LN_FLOOR) / -LN_FLOOR).coerceIn(0f, 1f).pow(1.6f)
        var bass = 0f
        for (b in 0 until 10) bass = max(bass, out[b])
        timeline.put(ts, out, bass, min(1f, sqrt(sq / N) * 3.2f))

        // bass onset: rise of the log energy between 40 and 150 Hz
        var fl = 0f
        for (i in 0 until LOW_BINS) {
            val v = ln(1f + 60f * sqrt(pow[i + 1]) / peak)
            fl += max(0f, v - prevLow[i])
            prevLow[i] = v
        }
        val idx = (fluxN % HIST).toInt()
        flux[idx] = fl; fluxTs[idx] = ts; fluxN++
        if (fluxN >= HIST) pick()
    }

    /** Peak picking with a look into the future (the queue runs seconds ahead of what is heard). */
    private fun pick() {
        val mid = ((fluxN - 1 - AHEAD) % HIST).toInt()
        val v = flux[mid]
        var mean = 0f; var mx = 0f
        for (i in 0 until HIST) mean += flux[i]
        mean /= HIST
        for (d in -4..4) mx = max(mx, flux[Math.floorMod(mid + d, HIST)])
        val t = fluxTs[mid]
        if (v >= mx && v > mean * 1.8f + 0.9f && (lastKick == Long.MIN_VALUE || t - lastKick > 200_000)) {
            lastKick = t   // the window sees a hit about 8 ms early, corrected below
            timeline.addKick(Pulse(t + 8_000, (0.45f + (v - mean) * 0.08f).coerceIn(0.45f, 1f), false))
        }
    }

    private companion object {
        const val N = 2048
        const val HOP = 480
        const val HIST = 64
        const val AHEAD = 24
        const val LOW_BINS = 6
        val LN_FLOOR = ln(0.008f)
    }
}
