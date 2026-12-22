package tv.mace.app

import android.content.Context
import android.graphics.BitmapFactory
import android.opengl.GLES30.*
import android.opengl.GLSurfaceView
import android.opengl.GLUtils
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import tv.mace.core.BANDS
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/** Numbers for the test overlay, written by the drawing thread. */
class FrameStats {
    @Volatile var frames = 0
    @Volatile var missed = 0
    @Volatile var worstMs = 0
    @Volatile var fps = 0f
    @Volatile var size = ""
    @Volatile var reset = true
}

/** The picture. Never waits: everything about the music was computed seconds before (see Timeline). */
class VizView(ctx: Context) : GLSurfaceView(ctx) {
    val stats = FrameStats()
    /** Shift of the picture against the sound in ms, set with left/right on the remote. */
    @Volatile var offsetMs = 0
    /** Step back behind the lyrics. */
    @Volatile var dim = false
    private val ui = Handler(Looper.getMainLooper())

    init {
        setEGLContextClientVersion(3)
        setEGLConfigChooser(8, 8, 8, 0, 0, 0)
        preserveEGLContextOnPause = true
        val d = ctx.getSystemService(WindowManager::class.java).defaultDisplay
        // the panel scales 1080p up itself; drawing 4K would only cost frames
        if (d.mode.physicalHeight > 1080) holder.setFixedSize(1920, 1080)
        setRenderer(VizRenderer(stats, d.refreshRate, { offsetMs }, { dim }) { w, h -> ui.post { holder.setFixedSize(w, h) } })
        renderMode = RENDERMODE_CONTINUOUSLY
    }
}

private class VizRenderer(
    private val stats: FrameStats, hz: Float, private val offsetMs: () -> Int, private val dim: () -> Boolean,
    private val resize: (Int, Int) -> Unit,
) : GLSurfaceView.Renderer {
    private val period = 1e9 / hz.coerceIn(24f, 144f)
    private var w = 1; private var h = 1

    private var bg = 0; private var up = 0; private var geo = 0; private var pic = 0
    private var fbo = 0; private var fboTex = 0
    private var quad = 0; private var dyn = 0
    private var coverTex = 0; private var coverSeen = -1; private var coverFade = 0f; private var hasCover = false

    // x, y, u (across), v (along), r, g, b, a
    private val verts = FloatArray(MAX_VERTS * STRIDE)
    private val buf: FloatBuffer = ByteBuffer.allocateDirect(verts.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
    private var n = 0

    private val bands = FloatArray(BANDS); private val shown = FloatArray(BANDS); private val extra = FloatArray(2)
    private var bass = 0f; private var level = 0f; private var kick = 0f; private var flow = 0f; private var idle = 1f; private var back = 0f
    private val c1 = floatArrayOf(1f, .54f, .12f); private val c2 = floatArrayOf(1f, .30f, .42f); private val c0 = floatArrayOf(.05f, .07f, .09f)
    private val t1 = c1.copyOf(); private val t2 = c2.copyOf(); private val t0 = c0.copyOf()

    private val ringAge = FloatArray(RINGS) { 9f }; private val ringPow = FloatArray(RINGS); private var ringNext = 0
    private val px = FloatArray(PARTS); private val py = FloatArray(PARTS); private val vx = FloatArray(PARTS); private val vy = FloatArray(PARTS)
    private val life = FloatArray(PARTS); private var partNext = 0
    private var seed = 12345

    private var clock = 0.0; private var lastNs = 0L; private var lastPulse = Long.MIN_VALUE
    private var secStart = 0L; private var secFrames = 0; private var secMissed = 0; private var badSecs = 0; private var scaled = 0
    private var warm = 0

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        bg = program(QUAD_VS, BG_FS); up = program(QUAD_VS, UP_FS); geo = program(GEO_VS, GEO_FS); pic = program(PIC_VS, PIC_FS)
        val ids = IntArray(2)
        glGenBuffers(2, ids, 0); quad = ids[0]; dyn = ids[1]
        val q = ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).asFloatBuffer().put(floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f))
        q.position(0)
        glBindBuffer(GL_ARRAY_BUFFER, quad); glBufferData(GL_ARRAY_BUFFER, 32, q, GL_STATIC_DRAW)
        glGenTextures(2, ids, 0); fboTex = ids[0]; coverTex = ids[1]
        for (t in ids) {
            glBindTexture(GL_TEXTURE_2D, t)
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR)
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE)
        }
        glBindTexture(GL_TEXTURE_2D, fboTex)
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, BG_W, BG_H, 0, GL_RGBA, GL_UNSIGNED_BYTE, null)
        glGenFramebuffers(1, ids, 0); fbo = ids[0]
        glBindFramebuffer(GL_FRAMEBUFFER, fbo)
        glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, fboTex, 0)
        glBindFramebuffer(GL_FRAMEBUFFER, 0)
        coverSeen = -1
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) { w = width; h = height; stats.size = "$width × $height"; warm = 0 }

    override fun onDrawFrame(gl: GL10?) {
        val dt = tick()
        val shownAt = (clock / 1000).toLong() + PIPELINE_US + offsetMs() * 1000L
        listen(shownAt, dt)
        loadCover()
        draw(dt)
    }

    /** Advances an even picture clock and counts missed frames. Returns seconds since the last picture. */
    private fun tick(): Float {
        val now = System.nanoTime()
        if (stats.reset) { stats.reset = false; stats.frames = 0; stats.missed = 0; stats.worstMs = 0; warm = 0 }
        if (lastNs == 0L) { lastNs = now; clock = now.toDouble(); secStart = now; return 0.016f }
        val gap = now - lastNs
        lastNs = now
        val steps = max(1, (gap / period).roundToInt())
        // on-time pictures advance by exactly one refresh, so motion stays even although the thread wakes unevenly
        val before = clock
        clock += steps * period
        val err = now - clock
        clock = if (err > 2 * period || err < -2 * period) now.toDouble() else clock + err * 0.05
        if (++warm > 60) {                       // the first second after a start is loading, not stutter
            stats.frames++; secFrames++
            if (gap > period * 1.5) { stats.missed += steps - 1; secMissed += steps - 1 }
            stats.worstMs = max(stats.worstMs, (gap / 1_000_000).toInt())
        }
        if (now - secStart >= 1_000_000_000L) {
            stats.fps = (secFrames * 1e9 / (now - secStart)).toFloat()
            // too slow for this size for five seconds in a row: draw smaller rather than stutter
            badSecs = if (secMissed > secFrames / 10) badSecs + 1 else 0
            if (badSecs >= 5 && scaled < 2) { scaled++; badSecs = 0; if (scaled == 1) resize(1280, 720) else resize(960, 540) }
            secStart = now; secFrames = 0; secMissed = 0
        }
        return ((clock - before) / 1e9).toFloat().coerceIn(0.001f, 0.1f)
    }

    private fun listen(localUs: Long, dt: Float) {
        val on = Engine.playing
        idle += ((if (on || Engine.paused) 0f else 1f) - idle) * min(1f, dt * 2)
        back += ((if (dim()) 1f else 0f) - back) * min(1f, dt * 4)
        if (on) {
            val at = Engine.heardAt(localUs)
            Engine.timeline.sample(at, bands, extra)
            if (lastPulse > at || at - lastPulse > 400_000) lastPulse = at - 20_000    // start or seek
            val p = Engine.timeline.pulse(lastPulse, at)
            if (p != null) { lastPulse = p.ts; hit(p.strength, p.downbeat) } else lastPulse = at
        } else { bands.fill(0f); extra.fill(0f); lastPulse = Long.MIN_VALUE }
        val fall = 1f - exp(-dt * 11f)
        for (i in 0 until BANDS) shown[i] = if (bands[i] > shown[i]) shown[i] + (bands[i] - shown[i]) * 0.75f else shown[i] + (bands[i] - shown[i]) * fall
        bass = if (extra[0] > bass) extra[0] else bass + (extra[0] - bass) * fall
        level += (extra[1] - level) * min(1f, dt * 6)
        kick *= exp(-dt * 5.5f)
        flow += dt * (0.10f + level * 0.35f + kick * 0.9f)
        Engine.colors.let { c ->
            rgb(c?.primary ?: c?.accent ?: 0xFF8A1F, t1, 0.55f); rgb(c?.accent ?: c?.primary ?: 0xFF4D6D, t2, 0.55f); rgb(c?.background ?: 0x141B20, t0, 0f)
        }
        val k = min(1f, dt * 1.6f)
        for (i in 0..2) { c1[i] += (t1[i] - c1[i]) * k; c2[i] += (t2[i] - c2[i]) * k; c0[i] += (min(t0[i], 0.22f) - c0[i]) * k }
        for (i in 0 until RINGS) ringAge[i] += dt
        for (i in 0 until PARTS) if (life[i] > 0) {
            life[i] -= dt * 0.7f; px[i] += vx[i] * dt; py[i] += vy[i] * dt
            val drag = 1f - dt * 1.3f; vx[i] *= drag; vy[i] *= drag
        }
    }

    private fun hit(strength: Float, downbeat: Boolean) {
        kick = max(kick, strength)
        ringAge[ringNext] = 0f; ringPow[ringNext] = strength * if (downbeat) 1.25f else 0.85f
        ringNext = (ringNext + 1) % RINGS
        repeat((14 + 26 * strength).toInt()) {
            val a = rnd() * 2 * PI.toFloat(); val s = (0.35f + rnd() * 0.9f) * (0.5f + strength * 0.6f)
            val i = partNext; partNext = (partNext + 1) % PARTS
            px[i] = cos(a) * RADIUS; py[i] = sin(a) * RADIUS; vx[i] = cos(a) * s; vy[i] = sin(a) * s; life[i] = 0.7f + rnd() * 0.5f
        }
    }

    private fun rnd(): Float { seed = seed * 1103515245 + 12345; return ((seed ushr 16) and 0x7fff) / 32767f }

    /** 0xRRGGBB → out; [bright] lifts dark cover colours so they glow on the dark picture. */
    private fun rgb(c: Int, out: FloatArray, bright: Float) {
        out[0] = (c shr 16 and 255) / 255f; out[1] = (c shr 8 and 255) / 255f; out[2] = (c and 255) / 255f
        val m = max(out[0], max(out[1], out[2]))
        if (m < bright) { val f = bright / max(m, 0.04f); for (i in 0..2) out[i] = min(1f, out[i] * f + 0.03f) }
    }

    private fun loadCover() {
        val id = Engine.coverId
        if (id != coverSeen && decoded?.first != id && decoding != id) {
            decoding = id
            val data = Engine.cover
            // decoding a picture takes several frames: never on the drawing thread
            Thread { decoded = id to data?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size) }.getOrNull() } }.start()
        }
        val d = decoded ?: return
        if (d.first == coverSeen) return
        coverSeen = d.first
        hasCover = d.second != null
        d.second?.let { b -> glBindTexture(GL_TEXTURE_2D, coverTex); GLUtils.texImage2D(GL_TEXTURE_2D, 0, b, 0); coverFade = 0f }
    }
    @Volatile private var decoded: Pair<Int, android.graphics.Bitmap?>? = null
    private var decoding = -2

    private fun draw(dt: Float) {
        glDisable(GL_BLEND); glDisable(GL_DEPTH_TEST)
        glBindFramebuffer(GL_FRAMEBUFFER, fbo); glViewport(0, 0, BG_W, BG_H)
        glUseProgram(bg)
        glUniform1f(loc(bg, "t"), flow); glUniform1f(loc(bg, "bass"), bass * (1 - idle) + 0.12f * idle); glUniform1f(loc(bg, "kick"), kick)
        glUniform3fv(loc(bg, "c0"), 1, c0, 0); glUniform3fv(loc(bg, "c1"), 1, c1, 0); glUniform3fv(loc(bg, "c2"), 1, c2, 0)
        glUniform1f(loc(bg, "aspect"), w.toFloat() / h)
        fullQuad()

        glBindFramebuffer(GL_FRAMEBUFFER, 0); glViewport(0, 0, w, h)
        glUseProgram(up); glActiveTexture(GL_TEXTURE0); glBindTexture(GL_TEXTURE_2D, fboTex); glUniform1i(loc(up, "tex"), 0)
        glUniform1f(loc(up, "seed"), flow % 1f)
        fullQuad()

        val vis = 1f - idle
        if (vis < 0.01f) return
        glEnable(GL_BLEND); glBlendFunc(GL_SRC_ALPHA, GL_ONE)
        n = 0
        val v = vis * (1f - 0.62f * back)
        rings(v); bars(v); sparks(v)
        if (n > 0) {
            buf.clear(); buf.put(verts, 0, n * STRIDE); buf.position(0)
            glUseProgram(geo); glUniform1f(loc(geo, "aspect"), w.toFloat() / h)
            glBindBuffer(GL_ARRAY_BUFFER, dyn); glBufferData(GL_ARRAY_BUFFER, n * STRIDE * 4, buf, GL_STREAM_DRAW)
            glEnableVertexAttribArray(0); glEnableVertexAttribArray(1); glEnableVertexAttribArray(2)
            glVertexAttribPointer(0, 2, GL_FLOAT, false, STRIDE * 4, 0)
            glVertexAttribPointer(1, 2, GL_FLOAT, false, STRIDE * 4, 8)
            glVertexAttribPointer(2, 4, GL_FLOAT, false, STRIDE * 4, 16)
            glDrawArrays(GL_TRIANGLES, 0, n)
            glDisableVertexAttribArray(1); glDisableVertexAttribArray(2)
        }

        coverFade = min(1f, coverFade + dt * 1.8f)
        glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA)
        glUseProgram(pic); glBindTexture(GL_TEXTURE_2D, coverTex); glUniform1i(loc(pic, "tex"), 0)
        glUniform1f(loc(pic, "aspect"), w.toFloat() / h); glUniform1f(loc(pic, "size"), (RADIUS - 0.035f) * (1f + 0.045f * bass + 0.05f * kick))
        glUniform1f(loc(pic, "alpha"), vis * (1f - 0.8f * back)); glUniform1f(loc(pic, "has"), if (hasCover) coverFade else 0f)
        glUniform3fv(loc(pic, "c0"), 1, c0, 0); glUniform3fv(loc(pic, "c1"), 1, c1, 0)
        fullQuad()
    }

    private fun loc(p: Int, name: String): Int {
        val byProg = names[p] ?: HashMap<String, Int>().also { names[p] = it }
        return byProg[name] ?: glGetUniformLocation(p, name).also { byProg[name] = it }
    }
    private val names = HashMap<Int, HashMap<String, Int>>()

    private fun fullQuad() {
        glBindBuffer(GL_ARRAY_BUFFER, quad); glEnableVertexAttribArray(0)
        glVertexAttribPointer(0, 2, GL_FLOAT, false, 0, 0); glDrawArrays(GL_TRIANGLE_STRIP, 0, 4)
    }

    private fun v(x: Float, y: Float, u: Float, s: Float, c: FloatArray, a: Float) {
        if (n >= MAX_VERTS) return
        var i = n++ * STRIDE
        verts[i++] = x; verts[i++] = y; verts[i++] = u; verts[i++] = s
        verts[i++] = c[0]; verts[i++] = c[1]; verts[i++] = c[2]; verts[i] = a
    }

    private val mix = FloatArray(3)

    /** 96 bars around the cover, bass at the bottom, treble at the top, both halves mirrored. */
    private fun bars(vis: Float) {
        val base = RADIUS * (1f + 0.045f * bass + 0.05f * kick) + 0.012f
        for (side in 0..1) for (i in 0 until BANDS) {
            val a = (-PI / 2 + (if (side == 0) 1 else -1) * (i + 0.5) / BANDS * PI).toFloat()
            val f = i / (BANDS - 1f)
            for (k in 0..2) mix[k] = c1[k] + (c2[k] - c1[k]) * f
            val len = 0.02f + shown[i] * (0.44f - 0.16f * f)
            val half = 0.0135f
            val dx = cos(a); val dy = sin(a); val tx = -dy * half * 1.9f; val ty = dx * half * 1.9f
            val x0 = dx * base; val y0 = dy * base; val x1 = dx * (base + len); val y1 = dy * (base + len)
            val al = vis * (0.55f + 0.45f * shown[i])
            v(x0 - tx, y0 - ty, -1f, 0f, mix, al); v(x0 + tx, y0 + ty, 1f, 0f, mix, al); v(x1 + tx, y1 + ty, 1f, 1f, mix, al)
            v(x0 - tx, y0 - ty, -1f, 0f, mix, al); v(x1 + tx, y1 + ty, 1f, 1f, mix, al); v(x1 - tx, y1 - ty, -1f, 1f, mix, al)
        }
    }

    /** A ring runs outward on every beat. */
    private fun rings(vis: Float) {
        for (r in 0 until RINGS) {
            val age = ringAge[r] / 1.5f
            if (age >= 1f) continue
            val rad = RADIUS + 0.05f + 1.6f * (1f - (1f - age) * (1f - age))
            val th = 0.02f + 0.05f * age
            val al = vis * ringPow[r] * (1f - age) * (1f - age) * 0.55f
            for (s in 0 until SEG) {
                val a0 = SIN_COS[s * 2]; val b0 = SIN_COS[s * 2 + 1]; val a1 = SIN_COS[s * 2 + 2]; val b1 = SIN_COS[s * 2 + 3]
                val i0 = rad - th; val o0 = rad + th
                v(b0 * i0, a0 * i0, -1f, .5f, c2, al); v(b0 * o0, a0 * o0, 1f, .5f, c2, al); v(b1 * o0, a1 * o0, 1f, .5f, c2, al)
                v(b0 * i0, a0 * i0, -1f, .5f, c2, al); v(b1 * o0, a1 * o0, 1f, .5f, c2, al); v(b1 * i0, a1 * i0, -1f, .5f, c2, al)
            }
        }
    }

    private fun sparks(vis: Float) {
        for (i in 0 until PARTS) {
            if (life[i] <= 0) continue
            val sp = sqrt(vx[i] * vx[i] + vy[i] * vy[i]) + 1e-4f
            val ux = vx[i] / sp; val uy = vy[i] / sp
            val l = 0.008f + sp * 0.03f; val q = 0.006f
            val al = vis * min(1f, life[i]) * 0.9f
            val ax = px[i] - ux * l; val ay = py[i] - uy * l; val bx = px[i] + ux * l; val by = py[i] + uy * l
            val tx = -uy * q; val ty = ux * q
            v(ax - tx, ay - ty, -1f, 0f, c1, al); v(ax + tx, ay + ty, 1f, 0f, c1, al); v(bx + tx, by + ty, 1f, 1f, c1, al)
            v(ax - tx, ay - ty, -1f, 0f, c1, al); v(bx + tx, by + ty, 1f, 1f, c1, al); v(bx - tx, by - ty, -1f, 1f, c1, al)
        }
    }

    private fun program(vs: String, fs: String): Int {
        fun sh(type: Int, src: String) = glCreateShader(type).also { s ->
            glShaderSource(s, "#version 300 es\nprecision highp float;\n$src"); glCompileShader(s)
            val ok = IntArray(1); glGetShaderiv(s, GL_COMPILE_STATUS, ok, 0)
            check(ok[0] != 0) { glGetShaderInfoLog(s) }
        }
        val p = glCreateProgram()
        glAttachShader(p, sh(GL_VERTEX_SHADER, vs)); glAttachShader(p, sh(GL_FRAGMENT_SHADER, fs))
        glLinkProgram(p)
        val ok = IntArray(1); glGetProgramiv(p, GL_LINK_STATUS, ok, 0)
        check(ok[0] != 0) { glGetProgramInfoLog(p) }
        names.remove(p)
        return p
    }

    private companion object {
        const val STRIDE = 8
        const val RINGS = 6
        const val PARTS = 280
        const val SEG = 72
        const val MAX_VERTS = (2 * BANDS + RINGS * SEG + PARTS) * 6
        const val RADIUS = 0.40f
        const val BG_W = 480
        const val BG_H = 270
        /** From drawing to the lit panel: about two refreshes; the rest is set with left/right. */
        const val PIPELINE_US = 35_000L
        val SIN_COS = FloatArray((SEG + 1) * 2) { val a = 2 * PI * (it / 2) / SEG; (if (it % 2 == 0) sin(a) else cos(a)).toFloat() }

        const val QUAD_VS = "layout(location=0) in vec2 p; out vec2 uv; void main(){ uv = p; gl_Position = vec4(p, 0., 1.); }"
        const val BG_FS = """
            in vec2 uv; out vec4 o; uniform float t, bass, kick, aspect; uniform vec3 c0, c1, c2;
            void main(){
                vec2 p = vec2(uv.x * aspect, uv.y); vec2 q = p * 1.1;
                for (float i = 1.; i < 4.; i++) {
                    q.x += .55 / i * sin(i * 1.7 * q.y + t * 1.3 + i);
                    q.y += .50 / i * cos(i * 1.5 * q.x + t * 1.1 + i * 2.);
                }
                float a = .5 + .5 * sin(q.x * 1.6 + q.y), b = .5 + .5 * cos(q.y * 1.9 - q.x);
                float r = length(p);
                float glow = exp(-r * r * (2.6 - 1.2 * bass));
                vec3 c = c0 * (.55 + .5 * a);
                c += c1 * a * a * (.10 + .24 * bass) + c2 * b * b * b * (.10 + .20 * bass);
                c += mix(c1, c2, a) * glow * (.10 + .30 * bass + .38 * kick);
                c *= 1. - .32 * smoothstep(.7, 2.1, r);
                o = vec4(c, 1.);
            }"""
        // a little noise against bands in dark gradients
        const val UP_FS = """
            in vec2 uv; out vec4 o; uniform sampler2D tex; uniform float seed;
            void main(){
                float d = fract(52.9829189 * fract(dot(gl_FragCoord.xy + seed * 61., vec2(.06711056, .00583715)))) - .5;
                o = vec4(texture(tex, uv * .5 + .5).rgb + d / 200., 1.);
            }"""
        const val GEO_VS = """
            layout(location=0) in vec2 p; layout(location=1) in vec2 s; layout(location=2) in vec4 c; out vec2 uv; out vec4 col; uniform float aspect;
            void main(){ uv = s; col = c; gl_Position = vec4(p.x / aspect, p.y, 0., 1.); }"""
        const val GEO_FS = """
            in vec2 uv; in vec4 col; out vec4 o;
            void main(){
                float d = abs(uv.x), core = 1. - smoothstep(.42, .60, d), halo = (1. - d) * (1. - d) * .5;
                float tip = smoothstep(1., .93, uv.y);
                o = vec4(col.rgb + core * .16, col.a * (core * .85 + halo) * (.35 + .65 * tip));
            }"""
        const val PIC_VS = """
            layout(location=0) in vec2 p; out vec2 uv; uniform float aspect, size;
            void main(){ uv = p * 1.02; gl_Position = vec4(p.x * 1.02 * size / aspect, p.y * 1.02 * size, 0., 1.); }"""
        const val PIC_FS = """
            in vec2 uv; out vec4 o; uniform sampler2D tex; uniform float alpha, has; uniform vec3 c0, c1;
            void main(){
                float r = length(uv), m = 1. - smoothstep(.985, 1., r);
                vec3 none = mix(c0 * 1.6, c1 * .55, .5 - .5 * uv.y);
                vec3 c = mix(none, texture(tex, vec2(uv.x, -uv.y) * .5 + .5).rgb, has);
                o = vec4(c, m * alpha);
            }"""
    }
}
