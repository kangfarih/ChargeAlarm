package com.farih.chargealarm

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** The app's own icons, as in the bottom bar: one thin line weight, with a light fill in [shape] when selected. */
class LineIcon(private val name: String, private val shape: String, private val detail: String) {
    val normal by lazy { draw(selected = false) }
    val selected by lazy { draw(selected = true) }

    private fun draw(selected: Boolean): ImageVector {
        val line = SolidColor(Color.Black)
        return ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
            addPath(
                addPathNodes(shape), fill = if (selected) line else null, fillAlpha = 0.18f, stroke = line,
                strokeLineWidth = 1.5f, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
            )
            addPath(
                addPathNodes(detail), stroke = line,
                strokeLineWidth = 1.5f, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
            )
        }.build()
    }

    companion object {
        val Home = LineIcon(
            "Home", "M4 10.6 L12 4 L20 10.6 V18.2 A1.8 1.8 0 0 1 18.2 20 H5.8 A1.8 1.8 0 0 1 4 18.2 Z", "M9.5 16 H14.5",
        )
        val Effects = LineIcon(
            "Effects", "M10.5 5 C11 10.4 12.1 11.5 17.5 12 C12.1 12.5 11 13.6 10.5 19 C10 13.6 8.9 12.5 3.5 12 C8.9 11.5 10 10.4 10.5 5 Z",
            "M18.5 3.5 V7.5 M16.5 5.5 H20.5",
        )
        val EffectsOff = LineIcon(
            "EffectsOff", "M10.5 5 C11 10.4 12.1 11.5 17.5 12 C12.1 12.5 11 13.6 10.5 19 C10 13.6 8.9 12.5 3.5 12 C8.9 11.5 10 10.4 10.5 5 Z",
            "M4 4 L20 20",
        )
        val Alerts = LineIcon(
            "Alerts", "M6.5 9.8 A5.5 5.5 0 0 1 17.5 9.8 C17.5 14.2 19.5 15 19.5 16.8 H4.5 C4.5 15 6.5 14.2 6.5 9.8 Z",
            "M10 19.6 C10.8 20.8 13.2 20.8 14 19.6",
        )
        val FullScreen = LineIcon("FullScreen", "M4 9 V4 H9 M20 9 V4 H15", "M4 15 V20 H9 M20 15 V20 H15")
        val Settings = LineIcon(
            "Settings", "M13 8 A2.5 2.5 0 1 0 18 8 A2.5 2.5 0 1 0 13 8 Z M6 16 A2.5 2.5 0 1 0 11 16 A2.5 2.5 0 1 0 6 16 Z",
            "M4 8 H13 M18 8 H20 M4 16 H6 M11 16 H20",
        )
    }
}
