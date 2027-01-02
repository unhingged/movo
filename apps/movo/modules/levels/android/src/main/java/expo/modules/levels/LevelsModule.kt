package expo.modules.levels

import android.content.Context
import android.media.AudioManager
import android.provider.Settings
import android.view.WindowManager
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.video.player.VideoPlayer
import kotlin.math.roundToInt

/** How bright movo's window is and how loud films are, while one plays. The brightness belongs to the window alone, so it is gone with it and needs no permission. */
class LevelsModule : Module() {
  private val window get() = appContext.currentActivity?.window
  private val audio get() = appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager

  override fun definition() = ModuleDefinition {
    Name("Levels")

    AsyncFunction<Double>("light") {
      val own = window?.attributes?.screenBrightness ?: -1f
      if (own >= 0) own.toDouble() else {
        val resolver = appContext.reactContext?.contentResolver
        (if (resolver == null) 128 else Settings.System.getInt(resolver, Settings.System.SCREEN_BRIGHTNESS, 128)) / 255.0
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setLight") { to: Double ->
      // 0 would turn some screens off
      window?.let { it.attributes = it.attributes.apply { screenBrightness = to.toFloat().coerceIn(0.01f, 1f) } }
      Unit
    }.runOnQueue(Queues.MAIN)

    AsyncFunction<Unit>("giveBack") {
      window?.let { it.attributes = it.attributes.apply { screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE } }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction<Double>("loud") {
      audio?.let { it.getStreamVolume(AudioManager.STREAM_MUSIC).toDouble() / it.getStreamMaxVolume(AudioManager.STREAM_MUSIC) } ?: 1.0
    }

    // Music from another app that goes on behind movo, and movo's own sound too
    Function("others") { audio?.isMusicActive ?: false }

    // How loud a player of expo-video is, and how long it takes to get there
    Function("fade") { player: VideoPlayer, to: Double, ms: Double -> Fade.to(to.toFloat(), ms, player) }

    // Without the device's own slider: movo shows its own at the edge
    AsyncFunction("setLoud") { to: Double ->
      audio?.let { if (!it.isVolumeFixed) it.setStreamVolume(AudioManager.STREAM_MUSIC, (to.coerceIn(0.0, 1.0) * it.getStreamMaxVolume(AudioManager.STREAM_MUSIC)).roundToInt(), 0) }
      Unit
    }
  }
}
