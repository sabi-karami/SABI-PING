package com.uacspoofer.mobile.vpn

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class TrafficStats(
    val uploadBytes: Long = 0L,
    val downloadBytes: Long = 0L,
    val uploadBytesPerSecond: Long = 0L,
    val downloadBytesPerSecond: Long = 0L,
)

/**
 * Turns raw engine counters into one connection session's totals.
 *
 * Raw counters belong to whatever engine or relay is running and start again at zero
 * whenever it restarts (recovery, server switch, Pause, handover). The session totals
 * here only ever grow: a raw counter that goes backwards, or a restart announced with
 * [sourceRestarted], is read as a fresh counter whose whole value is new traffic.
 * An all-zero reading means "no counter right now" (relay between restarts) and is skipped,
 * so the old counter coming back is not counted twice.
 *
 * Upload is [TunStats.txBytes] and download is [TunStats.rxBytes]. Speed is the byte delta
 * over the measured elapsed time of at least [MIN_RATE_WINDOW_MS].
 */
class SessionTrafficCounter {
    data class Delta(val upload: Long, val download: Long)

    private var lastTx = 0L
    private var lastRx = 0L
    private var haveBaseline = false
    private var restartPending = false

    var uploadBytes = 0L
        private set
    var downloadBytes = 0L
        private set
    var uploadBytesPerSecond = 0L
        private set
    var downloadBytesPerSecond = 0L
        private set

    private var rateMarkAt = -1L
    private var rateMarkUp = 0L
    private var rateMarkDown = 0L
    private var lastSampleAt = -1L

    /** A new connection: totals and speeds back to zero. */
    fun reset() {
        lastTx = 0L
        lastRx = 0L
        haveBaseline = false
        restartPending = false
        uploadBytes = 0L
        downloadBytes = 0L
        uploadBytesPerSecond = 0L
        downloadBytesPerSecond = 0L
        rateMarkAt = -1L
        rateMarkUp = 0L
        rateMarkDown = 0L
        lastSampleAt = -1L
    }

    /** The engine is being torn down and its counters will start from zero again. */
    fun sourceRestarted() {
        restartPending = true
    }

    /**
     * @param countFromZero true when the counter started with this session, so its first
     * reading is all session traffic; false for a counter that was already running (an
     * app-wide counter), whose first reading is only a baseline.
     */
    fun sample(raw: TunStats, nowMs: Long, countFromZero: Boolean = true): Delta {
        val tx = raw.txBytes.coerceAtLeast(0L)
        val rx = raw.rxBytes.coerceAtLeast(0L)
        var dUp = 0L
        var dDown = 0L
        if (tx != 0L || rx != 0L) {
            when {
                !haveBaseline -> {
                    if (countFromZero) {
                        dUp = tx
                        dDown = rx
                    }
                }
                restartPending || tx < lastTx || rx < lastRx -> {
                    // A fresh engine counter: everything it holds is new. An app-wide
                    // counter never restarts with the engine, so it is only re-baselined.
                    if (countFromZero) {
                        dUp = tx
                        dDown = rx
                    }
                }
                else -> {
                    dUp = tx - lastTx
                    dDown = rx - lastRx
                }
            }
            lastTx = tx
            lastRx = rx
            haveBaseline = true
            restartPending = false
        }
        uploadBytes += dUp
        downloadBytes += dDown
        updateRate(nowMs)
        return Delta(dUp, dDown)
    }

    private fun updateRate(nowMs: Long) {
        if (rateMarkAt < 0L || nowMs < rateMarkAt) {
            rateMarkAt = nowMs
            rateMarkUp = uploadBytes
            rateMarkDown = downloadBytes
            uploadBytesPerSecond = 0L
            downloadBytesPerSecond = 0L
            lastSampleAt = nowMs
            return
        }
        lastSampleAt = nowMs
        val elapsed = nowMs - rateMarkAt
        if (elapsed < MIN_RATE_WINDOW_MS) return
        uploadBytesPerSecond = ((uploadBytes - rateMarkUp) * 1_000L / elapsed).coerceAtLeast(0L)
        downloadBytesPerSecond = ((downloadBytes - rateMarkDown) * 1_000L / elapsed).coerceAtLeast(0L)
        rateMarkAt = nowMs
        rateMarkUp = uploadBytes
        rateMarkDown = downloadBytes
    }

    fun snapshot(): TrafficStats = TrafficStats(
        uploadBytes = uploadBytes,
        downloadBytes = downloadBytes,
        uploadBytesPerSecond = uploadBytesPerSecond,
        downloadBytesPerSecond = downloadBytesPerSecond,
    )

    companion object {
        const val MIN_RATE_WINDOW_MS = 500L
    }
}

/**
 * The one source of session traffic: the home and settings cards, the widget, the ongoing
 * notification and the daily / monthly usage all read what [update] publishes.
 */
object TrafficStatsStore {
    private val mutableStats = MutableStateFlow(TrafficStats())
    val stats: StateFlow<TrafficStats> = mutableStats.asStateFlow()

    @Volatile
    var monthlySink: ((Long, Long) -> Unit)? = null

    private val counter = SessionTrafficCounter()

    /** Start of a new connection (or the end of one): totals to zero. */
    @Synchronized
    fun reset() {
        counter.reset()
        mutableStats.value = TrafficStats()
    }

    /** The running engine is going away; its replacement's counters start from zero. */
    @Synchronized
    fun sourceRestarted() = counter.sourceRestarted()

    @Synchronized
    fun update(native: TunStats, timestampMs: Long, countFromZero: Boolean = true) {
        val delta = counter.sample(native, timestampMs, countFromZero)
        if (delta.upload > 0L || delta.download > 0L) {
            monthlySink?.invoke(delta.upload, delta.download)
        }
        mutableStats.value = counter.snapshot()
    }
}
