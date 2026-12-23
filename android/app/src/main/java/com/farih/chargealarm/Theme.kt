package com.farih.chargealarm

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

// Green from the app icon means charged; ember (the tertiary colours) means low battery.
private val light = lightColorScheme(
    primary = Color(0xFF14724A), onPrimary = Color.White,
    primaryContainer = Color(0xFFBDECD0), onPrimaryContainer = Color(0xFF063D25),
    secondary = Color(0xFF47645A), onSecondary = Color.White,
    secondaryContainer = Color(0xFFD3E8DD), onSecondaryContainer = Color(0xFF1B352B),
    tertiary = Color(0xFFB8431F), onTertiary = Color.White,
    tertiaryContainer = Color(0xFFFFD9CC), onTertiaryContainer = Color(0xFF551A07),
    error = Color(0xFFB3261E), onError = Color.White,
    background = Color(0xFFF5FAF7), onBackground = Color(0xFF15211C),
    surface = Color(0xFFF5FAF7), onSurface = Color(0xFF15211C),
    surfaceVariant = Color(0xFFDBE6E0), onSurfaceVariant = Color(0xFF4A5B53),
    surfaceContainerLowest = Color.White, surfaceContainerLow = Color(0xFFEFF6F2),
    surfaceContainer = Color(0xFFE7F0EB), surfaceContainerHigh = Color(0xFFDFEAE4),
    surfaceContainerHighest = Color(0xFFD6E3DC),
    outline = Color(0xFF6F8178), outlineVariant = Color(0xFFC3D1CA),
)

private val dark = darkColorScheme(
    primary = Color(0xFF74D6A0), onPrimary = Color(0xFF00391F),
    primaryContainer = Color(0xFF17573A), onPrimaryContainer = Color(0xFFC6F2D8),
    secondary = Color(0xFFB0CCBF), onSecondary = Color(0xFF1C352B),
    secondaryContainer = Color(0xFF2F4A3F), onSecondaryContainer = Color(0xFFD3E8DD),
    tertiary = Color(0xFFFFA283), onTertiary = Color(0xFF5B1B06),
    tertiaryContainer = Color(0xFF7A2F16), onTertiaryContainer = Color(0xFFFFDBCF),
    error = Color(0xFFFFB4AB), onError = Color(0xFF690005),
    background = Color(0xFF14211B), onBackground = Color(0xFFE2EDE7),
    surface = Color(0xFF14211B), onSurface = Color(0xFFE2EDE7),
    surfaceVariant = Color(0xFF3B4C44), onSurfaceVariant = Color(0xFFB4C6BD),
    surfaceContainerLowest = Color(0xFF0F1A15), surfaceContainerLow = Color(0xFF192820),
    surfaceContainer = Color(0xFF1E2E26), surfaceContainerHigh = Color(0xFF27392F),
    surfaceContainerHighest = Color(0xFF32463B),
    outline = Color(0xFF83958C), outlineVariant = Color(0xFF3B4C44),
)

private val type = Typography().run {
    copy(
        displayLarge = displayLarge.copy(
            fontSize = 64.sp, lineHeight = 68.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-2).sp,
            fontFeatureSettings = "tnum",       // digits keep their place as the level changes
        ),
        headlineSmall = headlineSmall.copy(
            fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.6).sp,
        ),
        titleLarge = titleLarge.copy(fontWeight = FontWeight.SemiBold, letterSpacing = (-0.3).sp),
        titleMedium = titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.sp),
        titleSmall = titleSmall.copy(fontSize = 15.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.sp),
        bodyLarge = bodyLarge.copy(letterSpacing = 0.1.sp),
        bodySmall = bodySmall.copy(fontSize = 13.sp, lineHeight = 18.sp, letterSpacing = 0.1.sp),
    )
}

@Composable
fun AppTheme(content: @Composable () -> Unit) =
    MaterialTheme(if (isSystemInDarkTheme()) dark else light, typography = type, content = content)
