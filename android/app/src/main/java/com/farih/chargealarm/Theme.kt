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

/** Which colours the app uses. */
enum class ThemeMode(val label: String) { SYSTEM("System"), LIGHT("Light"), DARK("Dark") }

// Plain white or charcoal, with the app icon's green as the only accent. Ember (the tertiary colours) means low battery.
private val light = lightColorScheme(
    primary = Color(0xFF11734A),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFCFEBDB),
    onPrimaryContainer = Color(0xFF0A3D27),
    secondary = Color(0xFF4C5A53),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFDFF0E6),
    onSecondaryContainer = Color(0xFF14382A),
    tertiary = Color(0xFFB8431F),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFFBDDD2),
    onTertiaryContainer = Color(0xFF5A1D09),
    error = Color(0xFFB3261E),
    onError = Color(0xFFFFFFFF),
    background = Color(0xFFFFFFFF),
    onBackground = Color(0xFF171A19),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF171A19),
    surfaceVariant = Color(0xFFE9ECEA),
    onSurfaceVariant = Color(0xFF626A66),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFFAFBFA),
    surfaceContainer = Color(0xFFF5F7F6),
    surfaceContainerHigh = Color(0xFFEEF1EF),
    surfaceContainerHighest = Color(0xFFE6EAE8),
    outline = Color(0xFFA4ADA8),
    outlineVariant = Color(0xFFE1E5E3),
)

private val dark = darkColorScheme(
    primary = Color(0xFF7FD6A6),
    onPrimary = Color(0xFF05361F),
    primaryContainer = Color(0xFF1E4D36),
    onPrimaryContainer = Color(0xFFC9F0DA),
    secondary = Color(0xFFB5C2BB),
    onSecondary = Color(0xFF1F2A25),
    secondaryContainer = Color(0xFF23392E),
    onSecondaryContainer = Color(0xFFCDEBDB),
    tertiary = Color(0xFFFFA587),
    onTertiary = Color(0xFF571A06),
    tertiaryContainer = Color(0xFF6B2C16),
    onTertiaryContainer = Color(0xFFFFDDD1),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    background = Color(0xFF111312),
    onBackground = Color(0xFFECEFED),
    surface = Color(0xFF111312),
    onSurface = Color(0xFFECEFED),
    surfaceVariant = Color(0xFF2B2F2D),
    onSurfaceVariant = Color(0xFF9BA49F),
    surfaceContainerLowest = Color(0xFF0C0E0D),
    surfaceContainerLow = Color(0xFF161918),
    surfaceContainer = Color(0xFF1A1D1C),
    surfaceContainerHigh = Color(0xFF222625),
    surfaceContainerHighest = Color(0xFF2C3130),
    outline = Color(0xFF626A66),
    outlineVariant = Color(0xFF2A2E2C),
)

private val type = Typography().run {
    copy(
        // Light, like the number on the alarm screen itself.
        displayLarge = displayLarge.copy(
            fontSize = 68.sp, lineHeight = 72.sp, fontWeight = FontWeight.Light, letterSpacing = (-2.5).sp,
            fontFeatureSettings = "tnum",       // digits keep their place as the level changes
        ),
        headlineSmall = headlineSmall.copy(
            fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.Medium, letterSpacing = (-0.4).sp,
        ),
        titleLarge = titleLarge.copy(fontSize = 20.sp, fontWeight = FontWeight.Medium, letterSpacing = (-0.2).sp),
        titleMedium = titleMedium.copy(fontSize = 16.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.sp),
        titleSmall = titleSmall.copy(fontSize = 14.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.sp),
        bodyLarge = bodyLarge.copy(fontSize = 15.sp, letterSpacing = 0.sp),
        bodyMedium = bodyMedium.copy(letterSpacing = 0.sp),
        bodySmall = bodySmall.copy(fontSize = 13.sp, lineHeight = 18.sp, letterSpacing = 0.sp),
        labelLarge = labelLarge.copy(letterSpacing = 0.sp),
        labelMedium = labelMedium.copy(letterSpacing = 0.sp),
    )
}

@Composable
fun ThemeMode.isDark() = when (this) {
    ThemeMode.SYSTEM -> isSystemInDarkTheme()
    ThemeMode.LIGHT -> false
    ThemeMode.DARK -> true
}

@Composable
fun AppTheme(isDark: Boolean, content: @Composable () -> Unit) =
    MaterialTheme(if (isDark) dark else light, typography = type, content = content)
