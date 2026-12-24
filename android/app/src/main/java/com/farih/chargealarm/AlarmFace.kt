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
 * The full-screen alarm draws it as is; the Effects tab draws a [compact] copy as a preview.
 */
@Composable
fun AlarmFace(
    config: AlertConfig,
    kind: AlertKind,
    percent: Int,
    snoozeMinutes: Int,
    onSnooze: () -> Unit,
    onStop: () -> Unit,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    onEffectFailed: () -> Unit = {},
) {
    val color = Color(config.color)
    val shadow = TextStyle(shadow = Shadow(Color(0xB0000000), Offset(0f, 2f), 18f))

    Box(modifier.fillMaxSize().background(color)) {
        config.effect?.let { effect ->
            key(effect, effect.version, kind, percent) {
                AndroidView(
                    factory = {
                        EffectView(it, effect, kind, percent, backdrop = config.color, onFailed = onEffectFailed)
                    },
                    update = {
                        it.speed = config.speed
                        it.intensity = config.intensity
                    },
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }
        // Keeps the white text readable on bright effects such as Frozen.
        if (config.effect != null) Box(Modifier.fillMaxSize().background(Color(0x40000000)))
        // The rune circle sits behind the text, so dim the middle to keep it readable.
        if (config.effect?.dimCenter == true) {
            Box(
                Modifier.fillMaxSize()
                    .background(Brush.radialGradient(listOf(Color(0xB0000000), Color.Transparent)))
            )
        }
        Column(
            (if (compact) Modifier.fillMaxSize().padding(16.dp) else Modifier.fillMaxSize().safeDrawingPadding().padding(32.dp)),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.weight(1f))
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
            Spacer(Modifier.weight(1f))
            val buttonHeight = if (compact) 44.dp else 60.dp
            Button(
                onClick = onSnooze,
                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black),
                modifier = Modifier.fillMaxWidth().height(buttonHeight),
            ) { Text("Snooze $snoozeMinutes min", fontSize = if (compact) 15.sp else 18.sp) }
            Spacer(Modifier.height(8.dp))
            TextButton(
                onClick = onStop,
                colors = ButtonDefaults.textButtonColors(
                    containerColor = Color(0x59000000), contentColor = Color.White,
                ),
                modifier = Modifier.fillMaxWidth().height(buttonHeight),
            ) { Text(kind.stopTitle, fontSize = if (compact) 14.sp else 17.sp) }
        }
    }
}
