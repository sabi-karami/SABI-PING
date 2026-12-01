package com.uacspoofer.mobile.ui

/**
 * The one ping scale for every chip and colour in the app, tuned for Iran where routes
 * under 600 ms are normal: never red below 600 ms.
 */
enum class PingQuality { GREAT, GOOD, SLOW, BAD, UNKNOWN }

/** <300 great, 300-600 good, 601-999 slow, >=1000 or timeout bad; null with no timeout is unknown. */
fun pingQuality(ms: Long?, timedOut: Boolean = false): PingQuality = when {
    timedOut -> PingQuality.BAD
    ms == null -> PingQuality.UNKNOWN
    ms < 0L -> PingQuality.BAD
    ms < 300L -> PingQuality.GREAT
    ms <= 600L -> PingQuality.GOOD
    ms < 1_000L -> PingQuality.SLOW
    else -> PingQuality.BAD
}

/** ARGB of each quality outside a theme (old screens); the shell maps them to its own palette. */
fun PingQuality.argb(): Long = when (this) {
    PingQuality.GREAT -> 0xFF3DDC84
    PingQuality.GOOD -> 0xFF2EC4B6
    PingQuality.SLOW -> 0xFFFFC857
    PingQuality.BAD -> 0xFFFF5A5F
    PingQuality.UNKNOWN -> 0xFF8A97A6
}
