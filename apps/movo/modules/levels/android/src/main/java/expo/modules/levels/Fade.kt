package expo.modules.levels

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import expo.modules.video.player.VideoPlayer
import kotlin.math.sqrt

/** The sound of a player goes evenly to another loudness. It runs here and not in JavaScript, because JavaScript is busiest just when somebody goes on to the next title, and the sound would hang there until everything is drawn. */
object Fade {
  private val main = Handler(Looper.getMainLooper())
  private val running = HashMap<VideoPlayer, Runnable>()

  fun to(loud: Float, ms: Double, player: VideoPlayer) {
    main.post {
      running.remove(player)?.let { main.removeCallbacks(it) }
      val from = player.volume
      val began = SystemClock.uptimeMillis()
      if (ms <= 0 || from == loud) {
        player.volume = loud
        return@post
      }
      val step = object : Runnable {
        override fun run() {
          val k = ((SystemClock.uptimeMillis() - began) / ms).coerceAtMost(1.0).toFloat()
          // Even for an ear, as in sound.ts
          val root = sqrt(from) + (sqrt(loud) - sqrt(from)) * k
          player.volume = if (k < 1) root * root else loud
          if (k < 1) main.postDelayed(this, 10) else running.remove(player)
        }
      }
      running[player] = step
      step.run()
    }
  }
}
