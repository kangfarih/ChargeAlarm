package com.farih.chargealarm

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView

/**
 * What the alarm looks like: the effect, the percent, the words and the two buttons.
 * The full-screen alarm draws it as is; the Effects tab draws a [compact] copy without the buttons as a preview.
 */
@Composable
fun AlarmFace(
    config: AlertConfig,
    kind: AlertKind,
    percent: Int,
    modifier: Modifier = Modifier,
    snoozeMinutes: Int = 0,
    onSnooze: () -> Unit = {},
    onStop: () -> Unit = {},
    compact: Boolean = false,
    onEffectFailed: () -> Unit = {},
) {
    val color = Color(config.color)

    Box(modifier.fillMaxSize().background(color)) {
        val playing = config.playing
        playing?.let { effect ->
            key(effect, effect.version, kind, percent) {
                AndroidView(
                    factory = {
                        EffectView(it, effect, kind, percent, backdrop = config.color, onFailed = onEffectFailed)
                    },
                    update = {
                        it.speed = config.speed
                        it.intensity = config.intensity
                        it.tuning = config.tuning
                    },
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }
        if (playing != null) Shade(playing.dimCenter)
        Column(
            (if (compact) Modifier.fillMaxSize().padding(16.dp) else Modifier.fillMaxSize().safeDrawingPadding().padding(32.dp)),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.weight(1f))
            AlarmWords(config, percent, compact)
            Spacer(Modifier.weight(1f))
            if (!compact) {
                Button(
                    onClick = onSnooze,
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black),
                    modifier = Modifier.fillMaxWidth().height(60.dp),
                ) { Text("Snooze $snoozeMinutes min", fontSize = 18.sp) }
                Spacer(Modifier.height(8.dp))
                TextButton(
                    onClick = onStop,
                    colors = ButtonDefaults.textButtonColors(
                        containerColor = Color(0x59000000), contentColor = Color.White,
                    ),
                    modifier = Modifier.fillMaxWidth().height(60.dp),
                ) { Text(kind.stopTitle, fontSize = 17.sp) }
            }
        }
    }
}

/** Darkens an effect a little, so the white words stay readable on bright ones such as Frozen. */
@Composable
fun Shade(dimCenter: Boolean) {
    Box(Modifier.fillMaxSize().background(Color(0x40000000)))
    // The rune circle sits behind the text, so dim the middle to keep it readable.
    if (dimCenter) {
        Box(
            Modifier.fillMaxSize()
                .background(Brush.radialGradient(listOf(Color(0xB0000000), Color.Transparent)))
        )
    }
}

/** The percent, title and message, below each other. */
@Composable
fun AlarmWords(config: AlertConfig, percent: Int, compact: Boolean) {
    val shadow = TextStyle(shadow = Shadow(Color(0xB0000000), Offset(0f, 2f), 18f))
    Text(
        "$percent%", color = Color.White, fontSize = if (compact) 52.sp else 88.sp,
        fontWeight = FontWeight.Light, style = shadow,
    )
    Text(
        config.filled(config.title, percent), color = Color.White, fontSize = if (compact) 20.sp else 28.sp,
        fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, style = shadow,
    )
    Spacer(Modifier.height(if (compact) 6.dp else 12.dp))
    Text(
        config.filled(config.message, percent), color = Color.White, fontSize = if (compact) 14.sp else 17.sp,
        textAlign = TextAlign.Center, style = shadow,
    )
}
