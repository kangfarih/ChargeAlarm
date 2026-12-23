package com.farih.chargealarm

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

private enum class Tab(val label: String, val icon: LineIcon) {
    HOME("Home", LineIcon.Home), EFFECTS("Effects", LineIcon.Effects),
    ALERTS("Alerts", LineIcon.Alerts), SETTINGS("Settings", LineIcon.Settings)
}

/** The bottom bar and the tab it shows. Each tab reads the saved settings when it opens. */
@Composable
fun AppShell(store: Store, resumes: Int, updates: UpdateChecker, theme: ThemeMode, onTheme: (ThemeMode) -> Unit) {
    var tab by rememberSaveable { mutableStateOf(Tab.HOME) }
    // Keeps each tab's scroll position and filter while the other one is showing.
    val tabs = rememberSaveableStateHolder()
    // Set while the user picks an effect for one alert, with the tab to go back to.
    var choosing by rememberSaveable { mutableStateOf<AlertKind?>(null) }
    var returnTo by rememberSaveable { mutableStateOf(Tab.HOME) }

    fun choose(kind: AlertKind) {
        returnTo = tab
        choosing = kind
        tabs.removeState(Tab.EFFECTS.name)      // start at the list, not at an effect left open earlier
        tab = Tab.EFFECTS
    }

    fun leave(next: Tab) {
        choosing = null
        tab = next
    }

    // Registered before the tab's own handler, so an open effect page closes first.
    BackHandler(tab != Tab.HOME) { leave(if (choosing != null) returnTo else Tab.HOME) }
    Scaffold(
        // Each screen pads itself for the status bar; the bar below handles the navigation bar.
        contentWindowInsets = WindowInsets(0),
        bottomBar = {
            BottomBar(tab) { if (it != tab) leave(it) }
        },
    ) { padding ->
        // imePadding keeps the text field being edited above the keyboard.
        Box(Modifier.padding(padding).consumeWindowInsets(padding).imePadding()) {
            // The tab fading out keeps the state it had, so its layout does not jump on the way.
            AnimatedContent(
                tab to choosing, contentKey = { it.first }, label = "tab",
                transitionSpec = { fadeIn(tween(220, delayMillis = 60)) togetherWith fadeOut(tween(90)) },
            ) { (shown, picking) ->
                tabs.SaveableStateProvider(shown.name) {
                    when (shown) {
                        Tab.HOME -> HomeScreen(store, resumes, updates, ::choose) { leave(Tab.ALERTS) }
                        Tab.EFFECTS -> EffectsScreen(store, picking) { leave(returnTo) }
                        Tab.ALERTS -> AlertsScreen(store, resumes, ::choose)
                        Tab.SETTINGS -> SettingsScreen(store, resumes, theme, onTheme)
                    }
                }
            }
        }
    }
}

/** A slim bar: a thin line on top, and the selected tab shown by colour alone. */
@Composable
private fun BottomBar(selected: Tab, onSelect: (Tab) -> Unit) {
    val colors = MaterialTheme.colorScheme
    Column(Modifier.background(colors.surface)) {
        HorizontalDivider(thickness = 1.dp, color = colors.outlineVariant)
        Row(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.navigationBars).selectableGroup()) {
            for (tab in Tab.entries) {
                val on = tab == selected
                val color by animateColorAsState(if (on) colors.primary else colors.onSurfaceVariant, label = "tab")
                Column(
                    Modifier.weight(1f).heightIn(min = 60.dp).selectable(on, role = Role.Tab) { onSelect(tab) }.padding(vertical = 8.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
                ) {
                    Icon(if (on) tab.icon.selected else tab.icon.normal, contentDescription = null, tint = color)
                    Text(tab.label, color = color, style = MaterialTheme.typography.labelMedium, maxLines = 1)
                }
            }
        }
    }
}
