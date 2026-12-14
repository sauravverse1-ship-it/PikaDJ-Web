package com.pikadj.web

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Binder
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.media.app.NotificationCompat.MediaStyle
import androidx.media.session.MediaButtonReceiver
import okhttp3.Request
import java.util.concurrent.Executors

class DjPlaybackService : Service() {

    companion object {
        private const val CHANNEL_ID = "pikadj_playback"
        private const val NOTIF_ID = 1001

        const val ACTION_PLAY_PAUSE = "com.pikadj.web.ACTION_PLAY_PAUSE"
        const val ACTION_NEXT = "com.pikadj.web.ACTION_NEXT"
        const val ACTION_PREV = "com.pikadj.web.ACTION_PREV"

        @Volatile
        var actionListener: ((String) -> Unit)? = null
    }

    inner class LocalBinder : Binder() {
        fun getService(): DjPlaybackService = this@DjPlaybackService
    }

    private val binder = LocalBinder()
    private lateinit var mediaSession: MediaSessionCompat
    private var wakeLock: PowerManager.WakeLock? = null
    private val artExecutor = Executors.newSingleThreadExecutor()

    private var currentTitle = "PikaDJ"
    private var currentArtist = "Ready to Mix"
    private var currentArtworkUrl = ""
    private var currentArtBitmap: Bitmap? = null
    private var isPlaying = false

    override fun onCreate() {
        super.onCreate()
        createChannel()

        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "PikaDJ::PlaybackWakeLock")

        mediaSession = MediaSessionCompat(this, "PikaDJWebSession").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPlay() {
                    actionListener?.invoke("play")
                }

                override fun onPause() {
                    actionListener?.invoke("pause")
                }

                override fun onSkipToNext() {
                    actionListener?.invoke("next")
                }

                override fun onSkipToPrevious() {
                    actionListener?.invoke("prev")
                }
            })
            isActive = true
        }
        updatePlaybackState(false)
        startForeground(NOTIF_ID, buildNotification())
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_PLAY_PAUSE -> actionListener?.invoke(if (isPlaying) "pause" else "play")
            ACTION_NEXT -> actionListener?.invoke("next")
            ACTION_PREV -> actionListener?.invoke("prev")
            else -> MediaButtonReceiver.handleIntent(mediaSession, intent)
        }
        return START_STICKY
    }

    fun updateNowPlaying(title: String, artist: String, artworkUrl: String, playing: Boolean) {
        val titleClean = title.ifBlank { "PikaDJ" }
        val artistClean = artist.ifBlank { "DJ Mix" }
        val artChanged = artworkUrl.isNotBlank() && artworkUrl != currentArtworkUrl

        currentTitle = titleClean
        currentArtist = artistClean
        isPlaying = playing

        if (playing) {
            if (wakeLock?.isHeld == false) wakeLock?.acquire(6 * 60 * 60 * 1000L)
        } else {
            if (wakeLock?.isHeld == true) runCatching { wakeLock?.release() }
        }

        updatePlaybackState(playing)
        updateSessionMetadata()
        refreshNotification()

        if (artChanged) {
            currentArtworkUrl = artworkUrl
            artExecutor.execute {
                val bmp = fetchBitmap(artworkUrl)
                if (bmp != null) {
                    currentArtBitmap = bmp
                    updateSessionMetadata()
                    refreshNotification()
                }
            }
        }
    }

    private fun fetchBitmap(url: String): Bitmap? = runCatching {
        val req = Request.Builder().url(url).build()
        InnerTubeClient.http.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return null
            val bytes = res.body?.bytes() ?: return null
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        }
    }.getOrNull()

    private fun updatePlaybackState(playing: Boolean) {
        val state = if (playing) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED
        val actions = PlaybackStateCompat.ACTION_PLAY or
            PlaybackStateCompat.ACTION_PAUSE or
            PlaybackStateCompat.ACTION_PLAY_PAUSE or
            PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
            PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
        mediaSession.setPlaybackState(
            PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(state, PlaybackStateCompat.PLAYBACK_POSITION_UNKNOWN, 1.0f)
                .build()
        )
    }

    private fun updateSessionMetadata() {
        val meta = MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, currentArtist)
            .apply {
                currentArtBitmap?.let { putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, it) }
            }
            .build()
        mediaSession.setMetadata(meta)
    }

    private fun refreshNotification() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIF_ID, buildNotification())
    }

    private fun buildNotification(): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val prevPending = PendingIntent.getService(
            this, 1,
            Intent(this, DjPlaybackService::class.java).setAction(ACTION_PREV),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val playPausePending = PendingIntent.getService(
            this, 2,
            Intent(this, DjPlaybackService::class.java).setAction(ACTION_PLAY_PAUSE),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val nextPending = PendingIntent.getService(
            this, 3,
            Intent(this, DjPlaybackService::class.java).setAction(ACTION_NEXT),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val playPauseIcon = if (isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
        val playPauseLabel = if (isPlaying) "Pause" else "Play"

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist)
            .setLargeIcon(currentArtBitmap)
            .setContentIntent(openIntent)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(isPlaying)
            .addAction(android.R.drawable.ic_media_previous, "Previous", prevPending)
            .addAction(playPauseIcon, playPauseLabel, playPausePending)
            .addAction(android.R.drawable.ic_media_next, "Next", nextPending)
            .setStyle(
                MediaStyle()
                    .setMediaSession(mediaSession.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2)
            )
            .build()
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(
                CHANNEL_ID,
                "PikaDJ Playback",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Background DJ playback controls"
                setShowBadge(false)
            }
            nm.createNotificationChannel(ch)
        }
    }

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onDestroy() {
        if (wakeLock?.isHeld == true) runCatching { wakeLock?.release() }
        mediaSession.isActive = false
        mediaSession.release()
        artExecutor.shutdownNow()
        super.onDestroy()
    }
}
