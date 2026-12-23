package com.farih.chargealarm

import android.content.Context
import android.content.Intent
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

private enum class SoundGroup(val label: String, val type: Int) {
    ALARMS("Alarms", RingtoneManager.TYPE_ALARM),
    BEEPS("Beeps", RingtoneManager.TYPE_NOTIFICATION),       // Android calls these notification sounds
    RINGTONES("Ringtones", RingtoneManager.TYPE_RINGTONE),
}

/** [uri] is null for the phone's default alarm. */
private data class Sound(val name: String, val uri: String?, val group: SoundGroup)

private fun phoneSounds(context: Context): List<Sound> {
    val sounds = mutableListOf(Sound("Default alarm", null, SoundGroup.ALARMS))
    for (group in SoundGroup.entries) {
        runCatching {
            val manager = RingtoneManager(context).apply { setType(group.type) }
            val cursor = manager.cursor
            while (cursor.moveToNext()) {
                sounds += Sound(
                    cursor.getString(RingtoneManager.TITLE_COLUMN_INDEX),
                    manager.getRingtoneUri(cursor.position).toString(), group,
                )
            }
        }
    }
    return sounds
}

private fun fileName(context: Context, uri: String): String = runCatching {
    context.contentResolver.query(Uri.parse(uri), arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
        ?.use { if (it.moveToFirst()) it.getString(0) else null }
}.getOrNull() ?: "Missing file (default is used)"

/** Plays a sound the way the alarm does, so it can be heard before it rings. */
private class Preview(private val context: Context) {
    var player by mutableStateOf<MediaPlayer?>(null)
        private set
    var uri by mutableStateOf<String?>(null)
        private set

    fun isPlaying(sound: String?) = player != null && uri == sound

    fun play(sound: String?, config: AlertConfig) {
        stop()
        val once = config.ringSeconds <= 1
        uri = sound
        player = openPlayer(context, sound, config.volume, loop = !once)?.apply {
            if (once) setOnCompletionListener { stop() }
            start()
        }
    }

    fun stop() {
        player?.release()
        player = null
    }
}

/** A preview that stops when "Ring for" runs out, or when its screen goes away. */
@Composable
private fun rememberPreview(ringSeconds: Int): Preview {
    val context = LocalContext.current
    val preview = remember { Preview(context) }
    DisposableEffect(Unit) { onDispose { preview.stop() } }
    LaunchedEffect(preview.player) {
        if (preview.player != null && ringSeconds > 1) {
            delay(ringSeconds * 1000L)
            preview.stop()
        }
    }
    return preview
}

@Composable
fun SoundRows(config: AlertConfig, onChange: (AlertConfig) -> Unit) {
    val context = LocalContext.current
    // Reading every sound takes a moment on some phones.
    val sounds by produceState(emptyList<Sound>()) { value = withContext(Dispatchers.IO) { phoneSounds(context) } }
    val preview = rememberPreview(config.ringSeconds)
    var picking by rememberSaveable { mutableStateOf(false) }

    val name = when {
        config.soundUri == null -> "Default alarm"
        sounds.isEmpty() -> "…"
        else -> sounds.firstOrNull { it.uri == config.soundUri }?.name ?: fileName(context, config.soundUri)
    }
    Row(
        Modifier.fillMaxWidth().clickable(onClickLabel = "Choose sound") { preview.stop(); picking = true }
            .padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("Sound", Modifier.padding(end = 16.dp))
        Text(
            "$name ›", Modifier.weight(1f), textAlign = TextAlign.End,
            color = MaterialTheme.colorScheme.primary,
        )
    }
    OutlinedButton(onClick = {
        if (preview.player != null) preview.stop() else preview.play(config.soundUri, config)
    }) { Text(if (preview.player == null) "▶ Play" else "■ Stop") }
    Text("Volume (of the phone's alarm volume)")
    SlimSlider(
        value = config.volume, valueRange = 0.1f..1f,
        onValueChange = {
            preview.player?.setVolume(it, it)
            onChange(config.copy(volume = it))
        },
    )
    ChoiceRow(
        "Ring for", if (config.ringSeconds <= 1) "One time" else "${config.ringSeconds} seconds",
        listOf(1, 10, 30, 60).map { seconds ->
            (if (seconds == 1) "One time" else "$seconds seconds") to { onChange(config.copy(ringSeconds = seconds)) }
        },
    )

    if (picking) {
        SoundSheet(sounds, config, onUse = { onChange(config.copy(soundUri = it)); picking = false }) { picking = false }
    }
}

/** Every sound on the phone, narrowed by typing or by group. Tapping one plays it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SoundSheet(sounds: List<Sound>, config: AlertConfig, onUse: (String?) -> Unit, onClose: () -> Unit) {
    val context = LocalContext.current
    val preview = rememberPreview(config.ringSeconds)
    var picked by rememberSaveable { mutableStateOf(config.soundUri) }
    var query by rememberSaveable { mutableStateOf("") }
    var group by rememberSaveable { mutableStateOf<SoundGroup?>(null) }
    val found = sounds.filter { (group == null || it.group == group) && it.name.contains(query.trim(), ignoreCase = true) }

    val chooseFile = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            onUse(uri.toString())
        }
    }

    ModalBottomSheet(onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxHeight(0.92f).imePadding().padding(horizontal = 20.dp)) {
            Text("Alarm sound", style = MaterialTheme.typography.titleLarge)
            OutlinedTextField(
                query, { query = it }, Modifier.fillMaxWidth().padding(top = 12.dp),
                placeholder = { Text("Search sounds") }, singleLine = true, shape = RoundedCornerShape(14.dp),
                trailingIcon = if (query.isEmpty()) null else {
                    { IconButton(onClick = { query = "" }) { Icon(Icons.Filled.Close, contentDescription = "Clear search") } }
                },
            )
            Row(
                Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                for (choice in listOf(null) + SoundGroup.entries) {
                    FilterChip(selected = choice == group, onClick = { group = choice }, label = { Text(choice?.label ?: "All") })
                }
            }
            LazyColumn(Modifier.weight(1f)) {
                if (found.isEmpty() && sounds.isNotEmpty()) {
                    item { Text("No sound has that name.", Modifier.padding(vertical = 16.dp)) }
                }
                for (section in SoundGroup.entries) {
                    val inSection = found.filter { it.group == section }
                    if (inSection.isEmpty()) continue
                    item { GroupTitle(section.label) }
                    items(inSection) { sound ->
                        val on = sound.uri == picked
                        val playing = preview.isPlaying(sound.uri)
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                                .background(if (on) MaterialTheme.colorScheme.secondaryContainer else Color.Transparent)
                                .selectable(on) {
                                    picked = sound.uri
                                    if (playing) preview.stop() else preview.play(sound.uri, config)
                                }
                                .padding(horizontal = 12.dp, vertical = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(if (playing) "■" else "▶", color = MaterialTheme.colorScheme.primary)
                            Text(sound.name, Modifier.weight(1f).padding(horizontal = 14.dp))
                            if (on) Icon(Icons.Filled.Check, contentDescription = null)
                        }
                    }
                }
            }
            TextButton(onClick = { preview.stop(); chooseFile.launch(arrayOf("audio/*")) }) {
                Text("Choose a file from your phone…")
            }
            Button(
                onClick = { onUse(picked) },
                modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp).height(48.dp),
            ) { Text("Use this sound") }
        }
    }
}
