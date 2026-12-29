package com.farih.chargealarm

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp

/**
 * What the phone must allow before every alarm works, then one test on a locked phone. It is gone once that is done,
 * and comes back when something is turned off later.
 */
@Composable
fun SetupCard(store: Store, settings: AppSettings, resumes: Int) {
    val context = LocalContext.current
    // `resumes` changes when the app returns from system settings, which re-reads these.
    val all = remember(resumes) { phoneAccess(context) }
    // Drawing over other apps is only for effects.
    val steps = all.filter { it.id != Access.OVERLAY || settings.showsEffects }
    val missing = steps.filter { !it.allowed }.map { it.id }.toSet()
    remember { store.startLockTest(context, missing.isEmpty()) }
    val test = rememberLockTest(context, store, resumes)
    val testing = !test.result.settled && LockTest.kind(settings) != null

    // What was missing when the card was folded. It opens again when something else goes missing.
    var folded by remember { mutableStateOf(store.setupFolded) }
    fun fold(on: Boolean) {
        folded = if (on) missing else null
        store.setupFolded = folded
    }
    val finished = missing.isEmpty() && !testing && !test.waiting
    LaunchedEffect(finished) { if (finished) fold(false) }
    val open = folded?.containsAll(missing) != true

    when {
        test.waiting -> Frame("Lock your phone now") {
            Text("The alarm rings in ${test.secondsLeft} s.", style = MaterialTheme.typography.bodyMedium)
            LinearProgressIndicator(
                { 1f - test.secondsLeft * 1000f / LockTest.WAIT_MS }, Modifier.fillMaxWidth(),
                trackColor = MaterialTheme.colorScheme.surface, drawStopIndicator = {},
            )
            TextButton(onClick = test::cancel) { Text("Cancel") }
        }
        missing.isNotEmpty() -> Frame(
            "Finish setup", "${steps.size - missing.size} of ${steps.size}", open, { fold(open) },
            whenFolded = { StepLine(steps) },
        ) {
            for (step in steps) StepRow(step, context)
        }
        testing -> LastCheck(test, open) { fold(open) }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LastCheck(test: LockTestState, open: Boolean, onFold: () -> Unit) {
    val context = LocalContext.current
    val (title, text) = when (test.result) {
        LockTest.MISSED -> "The alarm did not open" to
            "Your phone may be stopping the app. In the phone settings, let Battery Alarm start by itself and run in the " +
            "background. Then try again."
        LockTest.IN_USE -> "The phone was not locked" to "So the alarm did not ring. Press Start, then lock your phone."
        else -> "One last check" to "Press Start, then lock your phone. The alarm rings after ${LockTest.WAIT_MS / 1000} seconds."
    }
    Frame(title, null, open, onFold) {
        Text(text, style = MaterialTheme.typography.bodyMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = test::start) { Text(if (test.result == LockTest.MISSED) "Try again" else "Start") }
            if (test.result == LockTest.MISSED) {
                TextButton(onClick = {
                    val app = Uri.parse("package:${context.packageName}")
                    runCatching { context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app)) }
                }) { Text("Phone settings") }
            }
            TextButton(onClick = test::skip) { Text("Skip") }
        }
    }
}

/** The card itself. It folds when there is an [onFold]. */
@Composable
private fun Frame(
    title: String, count: String? = null, open: Boolean = true, onFold: (() -> Unit)? = null,
    whenFolded: @Composable () -> Unit = {}, content: @Composable ColumnScope.() -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    Card(
        Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = colors.secondaryContainer, contentColor = colors.onSecondaryContainer),
    ) {
        Column(Modifier.animateContentSize()) {
            val folds = if (onFold == null) Modifier else {
                Modifier.clickable(role = Role.Button, onClickLabel = if (open) "Fold" else "Open", onClick = onFold)
                    .semantics { stateDescription = if (open) "Open" else "Folded" }
            }
            Row(
                folds.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 16.dp),
                Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
            ) {
                Text(title, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                if (count != null) Text(count, style = MaterialTheme.typography.bodyMedium)
                if (onFold != null) {
                    Icon(if (open) Icons.Filled.KeyboardArrowUp else Icons.Filled.KeyboardArrowDown, contentDescription = null)
                }
            }
            if (open) {
                Column(
                    Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp), content = content,
                )
            } else whenFolded()
        }
    }
}

/** The steps as a line of circles. The title already says how many are done. */
@Composable
private fun StepLine(steps: List<Access>) {
    val colors = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        steps.forEachIndexed { index, step ->
            if (index > 0) {
                val both = step.allowed && steps[index - 1].allowed
                Box(Modifier.weight(1f).height(2.dp).background(if (both) colors.primary else colors.outline))
            }
            StepMark(step.allowed)
        }
    }
}

@Composable
private fun StepMark(done: Boolean) {
    val colors = MaterialTheme.colorScheme
    if (done) {
        Box(Modifier.size(24.dp).background(colors.primary, CircleShape), Alignment.Center) {
            Icon(Icons.Filled.Check, contentDescription = null, Modifier.size(16.dp), tint = colors.onPrimary)
        }
    } else {
        Box(Modifier.size(24.dp).border(1.5.dp, colors.onSecondaryContainer, CircleShape))
    }
}

@Composable
private fun StepRow(step: Access, context: Context) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 40.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
    ) {
        StepMark(step.allowed)
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) { stateDescription = if (step.allowed) "On" else "Off" }) {
            Text(step.title)
            if (!step.allowed) Text(step.why, style = MaterialTheme.typography.bodySmall)
        }
        if (!step.allowed) {
            Button(
                onClick = { step.open(context) },
                Modifier.semantics { contentDescription = "Allow ${step.title}" },
            ) { Text("Allow") }
        }
    }
}
