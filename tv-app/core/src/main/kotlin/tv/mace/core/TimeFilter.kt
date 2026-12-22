package tv.mace.core

import kotlin.math.abs
import kotlin.math.roundToLong
import kotlin.math.sqrt

/** Server clock ⇄ local clock (µs): the two-dimensional Kalman filter of the Sendspin spec (messaging.md, "Time filter"). */
class TimeFilter {
    private var offset = 0.0
    private var drift = 0.0
    private var pOO = Double.POSITIVE_INFINITY
    private var pOD = 0.0
    private var pDD = 0.0
    private var last = 0L
    private var useDrift = false

    @get:Synchronized var count = 0; private set
    @get:Synchronized val errorUs: Double get() = sqrt(pOO)

    @Synchronized
    fun update(t1: Long, t2: Long, t3: Long, t4: Long) {
        val m = (((t2 - t1) + (t3 - t4)) / 2).toDouble()
        val maxError = (((t4 - t1) - (t3 - t2)) / 2).toDouble()
        if (t4 <= last || maxError <= 0) return
        val dt = (t4 - last).toDouble()
        last = t4
        val r = (0.5 * maxError).let { it * it }
        if (count == 0) { offset = m; pOO = r; drift = 0.0; count = 1; return }
        if (count == 1) {
            drift = (m - offset) / dt
            pDD = (pOO + r) / (dt * dt)
            offset = m; pOO = r; count = 2
            return
        }
        val oP = offset + drift * dt
        var a = pOO + 2 * pOD * dt + pDD * dt * dt
        var b = pOD + pDD * dt
        var c = pDD + 1e-22 * dt
        val y = m - oP
        if (count < 100) count++ else if (abs(y) > 3.0 * maxError) { a *= 4.0; b *= 4.0; c *= 4.0 }
        val s = a + r
        val kO = a / s
        val kD = b / s
        offset = oP + kO * y
        drift += kD * y
        pOO = a - kO * a
        pOD = b - kD * a
        pDD = c - kD * b
        useDrift = drift * drift > 4.0 * pDD
    }

    @Synchronized
    fun toServer(client: Long): Long = client + (offset + (if (useDrift) drift else 0.0) * (client - last)).roundToLong()

    @Synchronized
    fun toClient(server: Long): Long {
        val d = if (useDrift) drift else 0.0
        // relative to `last`, so the doubles stay small and keep sub-microsecond precision
        return last + ((server - last - offset) / (1 + d)).roundToLong()
    }

    @Synchronized
    fun reset() { offset = 0.0; drift = 0.0; pOO = Double.POSITIVE_INFINITY; pOD = 0.0; pDD = 0.0; last = 0; useDrift = false; count = 0 }
}
