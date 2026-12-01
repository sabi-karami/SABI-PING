package com.uacspoofer.mobile.core

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * The connection lifecycle. Allowed moves:
 *
 * ```
 * DISCONNECTED/ERROR --tryBeginConnect--> CONNECTING --markConnected--> CONNECTED
 * CONNECTING/CONNECTED --tryBeginDisconnect--> DISCONNECTING --markDisconnected--> DISCONNECTED
 * CONNECTED --markConnecting--> CONNECTING (country/engine switch, reconnect)
 * any (but DISCONNECTING) --markError--> ERROR, which is retryable (tryBeginConnect)
 * any --markDisconnected--> DISCONNECTED
 * ```
 * Every transition also bumps [enteredAtMs] so watchdogs can tell how long a busy state lasted.
 *
 * [connectedSinceMs] is the wall time the *session* first reached CONNECTED. It survives the
 * engine-internal CONNECTED -> CONNECTING -> CONNECTED moves (network restore, health-check
 * reconnect, country/engine switch while on, PoW republish) and is cleared only when the session
 * really ends: DISCONNECTING (user stop), DISCONNECTED or ERROR. The home timer reads it, so the
 * clock no longer restarts at 00:00:00 when a screen is left and re-entered.
 */
class ConnectionStateMachine(
    initial: ConnectionState = ConnectionState.DISCONNECTED,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val mutableState = MutableStateFlow(initial)
    val state: StateFlow<ConnectionState> = mutableState.asStateFlow()

    private val mutableConnectedSince = MutableStateFlow(0L)

    /** Wall time the running session first connected, or 0 when there is no session. */
    val connectedSinceMs: StateFlow<Long> = mutableConnectedSince.asStateFlow()

    /** A start time saved before the process died; used once if the same session comes back up. */
    @Volatile private var restoredSinceMs: Long = 0L

    /** Wall time of the last state change. */
    @Volatile var enteredAtMs: Long = clock()
        private set

    private fun set(next: ConnectionState) {
        val now = clock()
        if (mutableState.value != next) enteredAtMs = now
        when (next) {
            ConnectionState.CONNECTED -> if (mutableConnectedSince.value <= 0L) {
                val restored = restoredSinceMs
                mutableConnectedSince.value = if (restored in 1..now) restored else now
            }
            ConnectionState.CONNECTING -> Unit // a reconnect inside the session keeps its start
            ConnectionState.DISCONNECTING, ConnectionState.DISCONNECTED, ConnectionState.ERROR -> {
                mutableConnectedSince.value = 0L
                restoredSinceMs = 0L
            }
        }
        if (next == ConnectionState.CONNECTED) restoredSinceMs = 0L
        mutableState.value = next
    }

    /**
     * The session start saved by an earlier process. Applied now when already connected without a
     * start, otherwise to the next CONNECTED of this session (dropped by a disconnect or error).
     */
    @Synchronized
    fun restoreConnectedSince(ms: Long) {
        if (ms <= 0L || ms > clock()) return
        if (mutableState.value == ConnectionState.CONNECTED) {
            if (mutableConnectedSince.value <= 0L || ms < mutableConnectedSince.value) mutableConnectedSince.value = ms
        } else {
            restoredSinceMs = ms
        }
    }

    @Synchronized
    fun tryBeginConnect(): Boolean {
        if (mutableState.value != ConnectionState.DISCONNECTED && mutableState.value != ConnectionState.ERROR) {
            return false
        }
        set(ConnectionState.CONNECTING)
        return true
    }

    @Synchronized
    fun markConnecting() {
        if (mutableState.value != ConnectionState.DISCONNECTING) {
            set(ConnectionState.CONNECTING)
        }
    }

    @Synchronized
    fun markConnected(): Boolean {
        // Idempotent: PoW coordinator may publish Connected before the VPN service
        // also calls markConnected. Returning false here used to trigger cleanupRoute()
        // which stopped a live Psiphon while the UI stayed green.
        if (mutableState.value == ConnectionState.CONNECTED) return true
        if (mutableState.value != ConnectionState.CONNECTING) return false
        set(ConnectionState.CONNECTED)
        return true
    }

    @Synchronized
    fun tryBeginDisconnect(): Boolean {
        if (mutableState.value != ConnectionState.CONNECTING && mutableState.value != ConnectionState.CONNECTED) {
            return false
        }
        set(ConnectionState.DISCONNECTING)
        return true
    }

    @Synchronized
    fun markDisconnected() {
        set(ConnectionState.DISCONNECTED)
    }

    @Synchronized
    fun markError() {
        if (mutableState.value != ConnectionState.DISCONNECTING) {
            set(ConnectionState.ERROR)
        }
    }

    /** Only if the state is still [expected]: used by watchdogs so they never undo a newer move. */
    @Synchronized
    fun resetIf(expected: ConnectionState, next: ConnectionState): Boolean {
        if (mutableState.value != expected) return false
        set(next)
        return true
    }
}
