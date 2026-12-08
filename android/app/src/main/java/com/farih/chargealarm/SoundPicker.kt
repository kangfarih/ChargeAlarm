package com.farih.chargealarm

import android.content.Context
import android.content.Intent
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.delay

private fun alarmSounds(context: Context): List<Pair<String, String?>> {
    val sounds = mutableListOf<Pair<String, String?>>("Default alarm" to null)
    runCatching {
        val manager = RingtoneManager(context).apply { setType(RingtoneManager.TYPE_ALARM) }
        val cursor = manager.cursor
        while (cursor.moveToNext()) {
            sounds += cursor.getString(RingtoneManager.TITLE_COLUMN_INDEX) to
                manager.getRingtoneUri(cursor.position).toString()
        }
    }
    return sounds
}

private fun fileName(context: Context, uri: String): String = runCatching {
    context.contentResolver.query(Uri.parse(uri), arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
        ?.use { if (it.moveToFirst()) it.getString(0) else null }
}.getOrNull() ?: "Missing file (default is used)"

@Composable
fun SoundRows(config: AlertConfig, onChange: (AlertConfig) -> Unit) {
    val context = LocalContext.current
    val sounds = remember { alarmSounds(context) }
    var player by remember { mutableStateOf<MediaPlayer?>(null) }

    fun stop() {
        player?.release()
        player = null
    }
    DisposableEffect(config.soundUri) { onDispose { stop() } }
    // The preview plays the way the alarm does: until "Ring for" runs out.
    LaunchedEffect(player) {
        if (player != null && config.ringSeconds > 1) {
            delay(config.ringSeconds * 1000L)
            stop()
        }
    }

    val chooseFile = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            onChange(config.copy(soundUri = uri.toString()))
        }
    }

    val name = sounds.firstOrNull { it.second == config.soundUri }?.first
        ?: fileName(context, config.soundUri.orEmpty())
    ChoiceRow("Sound", name, sounds.map { it.first to { onChange(config.copy(soundUri = it.second)) } })
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        OutlinedButton(onClick = {
            if (player != null) stop() else {
                val once = config.ringSeconds <= 1
                player = openPlayer(context, config.soundUri, config.volume, loop = !once)?.apply {
                    if (once) setOnCompletionListener { stop() }
                    start()
                }
            }
        }) { Text(if (player == null) "▶ Play" else "■ Stop") }
        TextButton(onClick = { chooseFile.launch(arrayOf("audio/*")) }) { Text("Choose file…") }
    }
    Text("Volume (of the phone's alarm volume)")
    Slider(
        value = config.volume, valueRange = 0.1f..1f,
        onValueChange = {
            player?.setVolume(it, it)
            onChange(config.copy(volume = it))
        },
    )
    ChoiceRow(
        "Ring for", if (config.ringSeconds <= 1) "One time" else "${config.ringSeconds} seconds",
        listOf(1, 10, 30, 60).map { seconds ->
            (if (seconds == 1) "One time" else "$seconds seconds") to { onChange(config.copy(ringSeconds = seconds)) }
        },
    )
}
