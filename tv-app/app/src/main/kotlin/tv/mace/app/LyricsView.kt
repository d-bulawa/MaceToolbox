package tv.mace.app

import android.content.Context
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.text.LineBreaker
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.view.View
import tv.mace.core.Lyrics

/**
 * Lyrics over the picture. With times: the sung line large, filled word by word, the next one below, like the
 * karaoke view of Mace Music. Without times: the whole text moves up with the song.
 * Only as large as the text needs, so that little of the screen is redrawn; draws only while visible; line breaks are computed once per line, never per picture.
 */
class LyricsView(ctx: Context) : View(ctx) {
    private val d = resources.displayMetrics.density
    var lyrics: Lyrics? = null
        set(v) { if (field !== v) { field = v; index = Int.MIN_VALUE; body = null; invalidate() } }
    /** Position in the song in ms, and its length. */
    var position: () -> Long = { 0 }
    var durationMs = 0L

    private fun paint(size: Float, weight: Int, color: Int) = TextPaint(TextPaint.ANTI_ALIAS_FLAG).apply {
        textSize = size * d; this.color = color
        typeface = if (android.os.Build.VERSION.SDK_INT >= 28) Typeface.create(Typeface.SANS_SERIF, weight, false) else Typeface.DEFAULT_BOLD
    }
    private val line = paint(46f, 800, 0xFFF2F4F5.toInt()).apply { setShadowLayer(14 * d, 0f, 2 * d, 0xCC000000.toInt()) }
    private val sung = paint(46f, 800, 0xFFFF9F1C.toInt())
    private val next = paint(24f, 600, 0xCCF2F4F5.toInt()).apply { setShadowLayer(8 * d, 0f, d, 0xCC000000.toInt()) }
    private val text = paint(28f, 600, 0xFFF2F4F5.toInt())
    private val shift = Matrix()

    private var index = Int.MIN_VALUE
    private var shownAt = 0L
    private var cur: StaticLayout? = null
    private var curSung: StaticLayout? = null
    private var nxt: StaticLayout? = null
    private var body: StaticLayout? = null
    private var fade: LinearGradient? = null

    private fun layout(s: String, p: TextPaint, spacing: Float = 1f) =
        StaticLayout.Builder.obtain(s, 0, s.length, p, width.coerceAtMost((860 * d).toInt()))
            .setAlignment(Layout.Alignment.ALIGN_CENTER).setLineSpacing(0f, spacing)
            .setBreakStrategy(LineBreaker.BREAK_STRATEGY_BALANCED).build()

    override fun onSizeChanged(w: Int, h: Int, ow: Int, oh: Int) {
        index = Int.MIN_VALUE; body = null
        sung.shader = LinearGradient(w * 0.25f, 0f, w * 0.75f, 0f, 0xFFFFB547.toInt(), 0xFFFF7A1A.toInt(), Shader.TileMode.CLAMP)
        fade = LinearGradient(0f, 0f, 0f, h.toFloat(),
            intArrayOf(0x00F2F4F5, 0xFFF2F4F5.toInt(), 0xFFF2F4F5.toInt(), 0x00F2F4F5), floatArrayOf(0f, 0.25f, 0.75f, 1f), Shader.TileMode.CLAMP)
        text.shader = fade
    }

    override fun onDraw(c: Canvas) {
        val l = lyrics ?: return
        if (l.timed) karaoke(c, l) else scroll(c, l)
    }

    private fun karaoke(c: Canvas, l: Lyrics) {
        val ms = position()
        val i = l.indexAt(ms + 150)
        if (i != index) {
            index = i; shownAt = System.nanoTime()
            val s = l.lines.getOrNull(i)?.text.orEmpty().ifEmpty { "♪" }
            cur = layout(s, line); curSung = layout(s, sung)
            nxt = l.lines.getOrNull(i + 1)?.let { layout(it.text.ifEmpty { "♪" }, next) }
        }
        val a = cur ?: return; val b = curSung ?: return
        val x = (width - a.width) / 2f
        val into = ((System.nanoTime() - shownAt) / 350e6f).coerceIn(0f, 1f)
        val y = height * 0.5f - a.height / 2f + (1 - into) * (1 - into) * 10 * d
        c.save(); c.translate(x, y); a.draw(c); c.restore()
        // fill in reading order: a wrapped line fills row by row
        val done = l.fill(i, ms)
        var left = done * a.text.length
        for (row in 0 until b.lineCount) {
            val chars = b.getLineEnd(row) - b.getLineStart(row)
            val f = (left / chars.coerceAtLeast(1)).coerceIn(0f, 1f)
            left -= chars
            if (f <= 0f) break
            val from = x + b.getLineLeft(row)
            c.save()
            c.clipRect(from, y + b.getLineTop(row), from + (b.getLineRight(row) - b.getLineLeft(row)) * f, y + b.getLineBottom(row))
            c.translate(x, y); b.draw(c); c.restore()
        }
        nxt?.let { c.save(); c.translate(x, height * 0.5f + a.height / 2f + 18 * d); it.draw(c); c.restore() }
        // nothing moves once the line is full: wait for the next one instead of redrawing every picture
        if (Engine.playing) if (into < 1f || (i >= 0 && done < 1f)) postInvalidateOnAnimation() else postInvalidateDelayed(40)
    }

    private fun scroll(c: Canvas, l: Lyrics) {
        val t = body ?: layout(l.plain, text, 1.35f).also { body = it }
        val p = if (durationMs > 0) (position().toFloat() / durationMs).coerceIn(0f, 1f) else 0f
        val y = height * 0.5f - t.height * p
        shift.setTranslate(0f, -y); fade?.setLocalMatrix(shift)
        c.save(); c.translate((width - t.width) / 2f, y); t.draw(c); c.restore()
        if (Engine.playing) postInvalidateDelayed(30)       // moves a few pixels per second
    }
}
