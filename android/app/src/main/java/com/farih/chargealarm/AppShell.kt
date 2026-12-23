package com.farih.chargealarm

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector

private enum class Tab(val label: String, val icon: ImageVector) {
    HOME("Home", Icons.Filled.Home), EFFECTS("Effects", Icons.Filled.Star)
}

/** The bottom bar and the tab it shows. Each tab reads the saved settings when it opens. */
@Composable
fun AppShell(store: Store, resumes: Int, updates: UpdateChecker) {
    var tab by rememberSaveable { mutableStateOf(Tab.HOME) }
    // Keeps each tab's scroll position and filter while the other one is showing.
    val tabs = rememberSaveableStateHolder()
    // Registered before the tab's own handler, so an open effect page closes first.
    BackHandler(tab != Tab.HOME) { tab = Tab.HOME }
    Scaffold(
        // Each screen pads itself for the status bar; the bar below handles the navigation bar.
        contentWindowInsets = WindowInsets(0),
        bottomBar = {
            NavigationBar {
                for (item in Tab.entries) {
                    NavigationBarItem(
                        selected = tab == item,
                        onClick = { tab = item },
                        icon = { Icon(item.icon, contentDescription = null) },
                        label = { Text(item.label) },
                    )
                }
            }
        },
    ) { padding ->
        // imePadding keeps the text field being edited above the keyboard.
        Box(Modifier.padding(padding).consumeWindowInsets(padding).imePadding()) {
            tabs.SaveableStateProvider(tab.name) {
                when (tab) {
                    Tab.HOME -> SettingsScreen(store, resumes, updates)
                    Tab.EFFECTS -> EffectsScreen(store)
                }
            }
        }
    }
}
