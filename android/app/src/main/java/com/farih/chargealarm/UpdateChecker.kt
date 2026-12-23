package com.farih.chargealarm

import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability

enum class UpdateState { NONE, AVAILABLE, DOWNLOADING, READY }

/**
 * Asks Google Play whether a newer version is live. Play does the downloading and installing; the app
 * only shows the state. Does nothing on a build that was not installed from Play (a debug build, an APK).
 */
class UpdateChecker(private val activity: ComponentActivity) {
    var state by mutableStateOf(UpdateState.NONE)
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
            else -> UpdateState.NONE
        }
    }

    fun register() = manager.registerListener(listener)

    fun unregister() = manager.unregisterListener(listener)

    /** Called each time the app comes to the front. A failure (no Play, offline) just leaves nothing to show. */
    fun check() {
        manager.appUpdateInfo.addOnSuccessListener {
            info = it
            state = when {
                it.installStatus() == InstallStatus.DOWNLOADED -> UpdateState.READY
                it.installStatus() == InstallStatus.DOWNLOADING -> UpdateState.DOWNLOADING
                it.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE &&
                    it.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE) -> UpdateState.AVAILABLE
                else -> UpdateState.NONE
            }
        }
    }

    /** Shows Play's own dialog; the download then runs in the background. */
    fun start() {
        val current = info ?: return
        runCatching {
            manager.startUpdateFlowForResult(current, launcher, AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build())
        }
    }

    /** Installs the downloaded update, which restarts the app. */
    fun restart() {
        manager.completeUpdate()
    }
}
