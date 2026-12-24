package com.farih.chargealarm

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.opengl.GLES30
import android.opengl.GLUtils
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.TextureView
import android.view.View
import kotlin.math.cos
import kotlin.math.sin

/**
 * Draws one effect. With a [backdrop] colour it is an opaque background that the
 * effect can bend; without one it is a see-through layer over other apps.
 *
 * A TextureView, not a GLSurfaceView: Android drops taps meant for the app below
 * when an overlay holds a separate surface layer.
 */
class EffectView(
    context: Context,
    private val effect: ScreenEffect,
    private val kind: AlertKind,
    private val percent: Int,
    private val backdrop: Long?,
    /** Called when a downloaded effect does not run on this phone. */
    private val onFailed: () -> Unit = {},
) : TextureView(context), TextureView.SurfaceTextureListener {

    private val started = SystemClock.elapsedRealtime()
    private val still =
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    private var renderer: Renderer? = null
    @Volatile private var visible = true

    /** How fast the effect moves (1 is normal) and how strong it is (1 is full). The Effects tab changes them live. */
    @Volatile var speed = 1f
    @Volatile var intensity = 1f

    init {
        isOpaque = backdrop != null
        surfaceTextureListener = this
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        visible = visibility == View.VISIBLE
    }

    override fun onSurfaceTextureAvailable(texture: SurfaceTexture, w: Int, h: Int) {
        renderer = Renderer(texture).also { it.resize(w, h) }
    }

    override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, w: Int, h: Int) {
        renderer?.resize(w, h)
    }

    override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
        renderer?.stop()
        renderer = null
        return false     // the render thread releases the texture when it is done with it
    }

    override fun onSurfaceTextureUpdated(texture: SurfaceTexture) = Unit

    /** One GL context on its own thread, drawing about 30 frames a second. */
    private inner class Renderer(private val texture: SurfaceTexture) {
        private val thread = HandlerThread("effect").apply { start() }
        private val handler = Handler(thread.looper)
        private var display: EGLDisplay = EGL14.EGL_NO_DISPLAY
        private var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
        private var surface: EGLSurface = EGL14.EGL_NO_SURFACE
        private var program = 0
        private var wantedW = 1
        private var wantedH = 1
        private var animated = 0f           // effect time: real time scaled by speed
        private var lastFrame = started

        private val frame = object : Runnable {
            override fun run() {
                if (visible) draw()
                handler.postDelayed(this, 33)
            }
        }

        init {
            handler.post {
                if (openGl()) {
                    program = build()
                    handler.post(frame)
                }
            }
        }

        // Half resolution: much cheaper for the GPU, and the effects are soft anyway.
        fun resize(width: Int, height: Int) {
            val nextW = maxOf(1, width / 2)
            val nextH = maxOf(1, height / 2)
            texture.setDefaultBufferSize(nextW, nextH)
            handler.post {
                wantedW = nextW
                wantedH = nextH
            }
        }

        fun stop() {
            handler.post {
                handler.removeCallbacksAndMessages(null)
                if (display != EGL14.EGL_NO_DISPLAY) {
                    EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
                    if (surface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, surface)
                    if (eglContext != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, eglContext)
                }
                texture.release()
                thread.quitSafely()
            }
        }

        private fun openGl(): Boolean {
            display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
            val version = IntArray(2)
            EGL14.eglInitialize(display, version, 0, version, 1)
            val wanted = intArrayOf(
                EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
                EGL14.EGL_RENDERABLE_TYPE, EGLExt.EGL_OPENGL_ES3_BIT_KHR, EGL14.EGL_NONE,
            )
            val configs = arrayOfNulls<EGLConfig>(1)
            val count = IntArray(1)
            EGL14.eglChooseConfig(display, wanted, 0, configs, 0, 1, count, 0)
            val config = configs[0] ?: return false
            eglContext = EGL14.eglCreateContext(
                display, config, EGL14.EGL_NO_CONTEXT,
                intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE), 0,
            )
            surface = EGL14.eglCreateWindowSurface(display, config, texture, intArrayOf(EGL14.EGL_NONE), 0)
            return EGL14.eglMakeCurrent(display, surface, surface, eglContext)
        }

        private fun build(): Int {
            val wanted = Effects.find(effect.key) ?: effect      // the newest download of it
            // Nothing wrong with a download may take the alarm down with it.
            fun attempt(effect: ScreenEffect) = runCatching { build(effect) }
                .onFailure { Log.e("ChargeAlarm", "Effect ${effect.shader} failed: $it") }.getOrDefault(0)
            val next = attempt(wanted)
            if (next != 0 || wanted.source == null) return next
            post(onFailed)
            // An update that does not run here: show the effect that came with the app.
            return builtInEffects.firstOrNull { it.shader == wanted.shader }?.let(::attempt) ?: 0
        }

        private fun asset(name: String) = context.assets.open(name).bufferedReader().use { it.readText() }

        private fun build(effect: ScreenEffect): Int {
            val source = runCatching {
                effect.source?.let { asset("engine_head.glsl") + "\n" + it.readText() + "\n" + asset("engine_main.glsl") }
                    ?: asset("effects.glsl")
            }.getOrNull() ?: return 0
            val vertex = compile(
                GLES30.GL_VERTEX_SHADER,
                """#version 300 es
                out vec2 vUv;
                void main() {
                    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
                    vUv = vec2(p.x, 1.0 - p.y);
                    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
                }""".trimIndent(),
            )
            val fragment =
                compile(GLES30.GL_FRAGMENT_SHADER, "#version 300 es\n#define EFFECT ${effect.shader}\n$source")
            if (vertex == 0 || fragment == 0) return 0
            val next = GLES30.glCreateProgram()
            GLES30.glAttachShader(next, vertex)
            GLES30.glAttachShader(next, fragment)
            GLES30.glLinkProgram(next)
            val linked = IntArray(1)
            GLES30.glGetProgramiv(next, GLES30.GL_LINK_STATUS, linked, 0)
            if (linked[0] == 0) {
                Log.e("ChargeAlarm", "Effect link failed: ${GLES30.glGetProgramInfoLog(next)}")
                return 0
            }
            GLES30.glUseProgram(next)
            effect.textures.forEachIndexed { unit, name ->
                val bitmap = context.assets.open(name).use(BitmapFactory::decodeStream)
                val wrap = if (effect.mirrorTextures) GLES30.GL_MIRRORED_REPEAT else GLES30.GL_REPEAT
                upload(unit, bitmap, wrap)
            }
            backdrop?.let { upload(2, backdropPicture(it.toInt()), GLES30.GL_CLAMP_TO_EDGE) }
            listOf("uTex0", "uTex1", "uScreen").forEachIndexed { unit, name ->
                GLES30.glUniform1i(GLES30.glGetUniformLocation(next, name), unit)
            }
            return next
        }

        private fun draw() {
            // Draw at the size the buffer really has: Android can reset it behind our back.
            val size = IntArray(2)
            EGL14.eglQuerySurface(display, surface, EGL14.EGL_WIDTH, size, 0)
            EGL14.eglQuerySurface(display, surface, EGL14.EGL_HEIGHT, size, 1)
            val (w, h) = size
            if (w != wantedW || h != wantedH) texture.setDefaultBufferSize(wantedW, wantedH)
            GLES30.glViewport(0, 0, w, h)
            // An effect that cannot run leaves the plain alert colour on the alarm screen, not black.
            val plain = backdrop?.takeIf { program == 0 }?.toInt()
            if (plain == null) GLES30.glClearColor(0f, 0f, 0f, 0f)
            else GLES30.glClearColor((plain shr 16 and 0xFF) / 255f, (plain shr 8 and 0xFF) / 255f, (plain and 0xFF) / 255f, 1f)
            GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT)
            if (program != 0) {
                fun location(name: String) = GLES30.glGetUniformLocation(program, name)
                val now = SystemClock.elapsedRealtime()
                animated += (now - lastFrame) / 1000f * speed
                lastFrame = now
                val real = (now - started) / 1000f
                val time = if (still) 10f else animated
                GLES30.glUniform2f(location("uSize"), w.toFloat(), h.toFloat())
                GLES30.glUniform1f(location("uTime"), time)
                GLES30.glUniform1f(location("uStrength"), minOf(1f, 0.6f + time / 50f))
                GLES30.glUniform1f(location("uAmount"), intensity)
                GLES30.glUniform1f(location("uFade"), minOf(1f, real / 0.5f))
                GLES30.glUniform1f(location("uKind"), if (kind == AlertKind.FULL) 0f else 1f)
                GLES30.glUniform1f(location("uPercent"), percent.toFloat())
                GLES30.glUniform1f(location("uLive"), if (backdrop != null) 1f else 0f)
                GLES30.glUniform2f(
                    location("uCursor"),
                    w * (0.5f + 0.3f * sin(time * 0.7f)), h * (0.45f + 0.22f * cos(time * 0.9f)),
                )
                GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)
            }
            EGL14.eglSwapBuffers(display, surface)
        }
    }

    private fun compile(type: Int, source: String): Int {
        val shader = GLES30.glCreateShader(type)
        GLES30.glShaderSource(shader, source)
        GLES30.glCompileShader(shader)
        val ok = IntArray(1)
        GLES30.glGetShaderiv(shader, GLES30.GL_COMPILE_STATUS, ok, 0)
        if (ok[0] != 0) return shader
        Log.e("ChargeAlarm", "Effect ${effect.shader} failed: ${GLES30.glGetShaderInfoLog(shader)}")
        return 0
    }

    private fun upload(unit: Int, bitmap: Bitmap, wrap: Int) {
        val id = IntArray(1)
        GLES30.glGenTextures(1, id, 0)
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0 + unit)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, id[0])
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, wrap)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, wrap)
        GLUtils.texImage2D(GLES30.GL_TEXTURE_2D, 0, bitmap, 0)
        bitmap.recycle()
    }

    /** A soft picture in the alert colour, with enough detail for ice or water to bend. */
    private fun backdropPicture(color: Int): Bitmap {
        val w = 360
        val h = 780
        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.shader = LinearGradient(0f, 0f, w * 0.6f, h.toFloat(), color, shade(color, 0.18f), Shader.TileMode.CLAMP)
        canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), paint)
        val glows = listOf(
            Triple(0.15f, 0.12f, 150f), Triple(0.9f, 0.32f, 120f), Triple(0.25f, 0.68f, 170f),
            Triple(0.8f, 0.86f, 130f), Triple(0.55f, 0.5f, 90f),
        )
        for ((x, y, radius) in glows) {
            paint.shader = RadialGradient(x * w, y * h, radius, 0x40FFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP)
            canvas.drawCircle(x * w, y * h, radius, paint)
        }
        paint.shader = null
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 2f
        paint.color = 0x22FFFFFF
        for (i in 1..9) canvas.drawCircle(w * 0.5f, h * 0.38f, i * 48f, paint)
        return bitmap
    }

    private fun shade(color: Int, factor: Float): Int {
        val r = ((color shr 16 and 0xFF) * factor).toInt()
        val g = ((color shr 8 and 0xFF) * factor).toInt()
        val b = ((color and 0xFF) * factor).toInt()
        return (0xFF shl 24) or (r shl 16) or (g shl 8) or b
    }
}
