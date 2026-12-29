package com.farih.chargealarm

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp

private const val PRIVACY_POLICY = "https://github.com/kangfarih/ChargeAlarm/blob/main/docs/privacy-policy.md"

/** What is not about one alert: snooze length, phone permissions, and the app itself. */
@Composable
fun SettingsScreen(store: Store, resumes: Int, theme: ThemeMode, onTheme: (ThemeMode) -> Unit) {
    val context = LocalContext.current
    val (settings, update) = rememberSettings(store)

    TabPage("Settings") {
        Panel {
            ChoiceRow("Snooze for", "${settings.snoozeMinutes} minutes", listOf(5, 10, 15, 30, 60).map {
                "$it minutes" to { update(settings.copy(snoozeMinutes = it)) }
            })
        }

        GroupTitle("Theme")
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            ThemeMode.entries.forEachIndexed { index, mode ->
                SegmentedButton(
                    selected = mode == theme, onClick = { onTheme(mode) },
                    shape = SegmentedButtonDefaults.itemShape(index, ThemeMode.entries.size),
                ) { Text(mode.label) }
            }
        }

        GroupTitle("Phone permissions")
        Panel {
            // `resumes` changes when the app returns from system settings, which re-reads these.
            val access = remember(resumes) { phoneAccess(context) }
            for (item in access) {
                Row(
                    Modifier.fillMaxWidth().clickable { item.open(context) }.padding(vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f).padding(end = 12.dp)) {
                        Text(item.title)
                        Text(
                            item.why, style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Text(
                        if (item.allowed) "On" else "Off",
                        color = if (item.allowed) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.error,
                    )
                }
            }
        }

        if (LockTest.kind(settings) != null) {
            GroupTitle("Test")
            Panel {
                val test = rememberLockTest(context, store, resumes)
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f).padding(end = 12.dp)) {
                        Text("Alarm on a locked phone")
                        Text(
                            when {
                                test.waiting -> "Lock your phone now. It rings in ${test.secondsLeft} s."
                                test.result == LockTest.PASSED -> "The alarm opened the last time"
                                test.result == LockTest.MISSED -> "The alarm did not open. Check the permissions above, and that the phone does not stop the app."
                                test.result == LockTest.IN_USE -> "The phone was not locked, so the alarm did not ring"
                                else -> "Press Start, then lock your phone"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (test.waiting) TextButton(onClick = test::cancel) { Text("Cancel") }
                    else OutlinedButton(onClick = test::start) { Text("Start") }
                }
            }
        }

        GroupTitle("About")
        Panel {
            val version = remember { context.packageManager.getPackageInfo(context.packageName, 0).versionName }
            Row(Modifier.fillMaxWidth()) {
                Text("Version", Modifier.weight(1f))
                Text("$version", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            val links = LocalUriHandler.current
            // openUri throws on a device with no browser.
            Row(
                Modifier.fillMaxWidth().clickable { runCatching { links.openUri(PRIVACY_POLICY) } }
                    .padding(vertical = 6.dp)
            ) { Text("Privacy policy", color = MaterialTheme.colorScheme.primary) }
            Text(
                "Credits: frost photo by Lordnikon (public domain), ambientCG Ice001 (CC0), " +
                    "OpenGameArt cracks 3 (CC0).",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
