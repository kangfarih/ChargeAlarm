package com.farih.chargealarm

import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability

enum class UpdateState {
    /** Not asked yet. */
    NONE,
    CHECKING,
    /** This is the newest version. */
    CURRENT,
    /** Google Play did not answer: offline, no Play, or a build that Play did not install. */
    FAILED,
    AVAILABLE, DOWNLOADING, READY;

    /** True when there is an update to do something about. */
    val found get() = this == AVAILABLE || this == DOWNLOADING || this == READY
}

/**
 * Asks Google Play whether a newer version is live. Play does the downloading and installing; the app
 * only shows the state. A build that was not installed from Play (a debug build, an APK) gets no answer.
 */
class UpdateChecker(private val activity: ComponentActivity) {
    var state by mutableStateOf(UpdateState.NONE)
        private set

    /** The version code Google Play offers, or 0 before it has answered. */
    var version by mutableIntStateOf(0)
        private set

    private val manager = AppUpdateManagerFactory.create(activity)
    private var info: AppUpdateInfo? = null

    // Must be registered before the activity starts, which is why this is created in onCreate.
    private val launcher = activity.registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) {
        check()     // "No thanks" leaves the update available; accepting starts the download
    }

    private val listener = InstallStateUpdatedListener {
        state = when (it.installStatus()) {
            InstallStatus.DOWNLOADED -> UpdateState.READY
            InstallStatus.PENDING, InstallStatus.DOWNLOADING, InstallStatus.INSTALLING -> UpdateState.DOWNLOADING
            InstallStatus.FAILED, InstallStatus.CANCELED -> UpdateState.AVAILABLE     // it can be tried again
            else -> UpdateState.NONE
        }
    }

    fun register() = manager.registerListener(listener)

    fun unregister() = manager.unregisterListener(listener)

    /** Called each time the app comes to the front, and by the button in Settings. */
    fun check() {
        // An update that was found stays on screen while asking again.
        if (!state.found) state = UpdateState.CHECKING
        manager.appUpdateInfo.addOnFailureListener {
            if (!state.found) state = UpdateState.FAILED
        }.addOnSuccessListener {
            info = it
            version = it.availableVersionCode()
            state = when {
                it.installStatus() == InstallStatus.DOWNLOADED -> UpdateState.READY
                it.installStatus() == InstallStatus.DOWNLOADING -> UpdateState.DOWNLOADING
                it.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE -> UpdateState.AVAILABLE
                else -> UpdateState.CURRENT
            }
        }
    }

    /** Shows Play's own dialog; the download then runs in the background. Without it, the app's page in Play has the update. */
    fun start() {
        val current = info?.takeIf { it.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE) } ?: return openStore()
        runCatching {
            manager.startUpdateFlowForResult(current, launcher, AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build())
        }.onFailure { openStore() }
    }

    /** Opens the app's page in Google Play, or on the web on a phone without Play. */
    fun openStore() {
        val page = "details?id=${activity.packageName}"
        for (address in listOf("market://$page", "https://play.google.com/store/apps/$page")) {
            if (runCatching { activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(address))) }.isSuccess) return
        }
    }

    /** Installs the downloaded update, which restarts the app. */
    fun restart() {
        manager.completeUpdate()
    }
}
