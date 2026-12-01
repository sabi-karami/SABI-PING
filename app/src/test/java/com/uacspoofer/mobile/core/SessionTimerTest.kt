package com.uacspoofer.mobile.core

import com.uacspoofer.mobile.ui.shell.sessionClockText
import org.junit.Assert.assertEquals
import org.junit.Test

class SessionTimerTest {
    private var now = 10_000_000_000L
    private fun machine() = ConnectionStateMachine(clock = { now })

    @Test fun connectedSinceIsSetOnceForTheSession() {
        val m = machine()
        assertEquals(0L, m.connectedSinceMs.value)
        m.tryBeginConnect(); now += 5_000
        m.markConnected()
        assertEquals(10_000_005_000L, m.connectedSinceMs.value)
        // Engine-internal reconnects (network restore, PoW republish, country switch) keep it.
        now += 60_000; m.markConnecting(); now += 3_000; m.markConnected()
        assertEquals(10_000_005_000L, m.connectedSinceMs.value)
        m.markConnected()
        assertEquals(10_000_005_000L, m.connectedSinceMs.value)
    }

    @Test fun endingTheSessionClearsIt() {
        val m = machine()
        m.tryBeginConnect(); m.markConnected()
        m.tryBeginDisconnect()
        assertEquals(0L, m.connectedSinceMs.value)
        m.markDisconnected(); now += 10_000
        m.tryBeginConnect(); m.markConnected()
        assertEquals(now, m.connectedSinceMs.value)
        m.markError()
        assertEquals(0L, m.connectedSinceMs.value)
    }

    @Test fun restoredStartSurvivesAProcessRestart() {
        val m = machine()
        m.restoreConnectedSince(now - 3_600_000L)
        m.tryBeginConnect(); m.markConnected()
        assertEquals(now - 3_600_000L, m.connectedSinceMs.value)
        val n = machine()
        n.tryBeginConnect(); n.markConnected()
        n.restoreConnectedSince(now - 100_000L) // already connected: earlier start wins
        assertEquals(now - 100_000L, n.connectedSinceMs.value)
        val o = machine()
        o.restoreConnectedSince(now - 1_000L)
        o.markDisconnected() // the restored session ended: a later connect starts fresh
        o.tryBeginConnect(); o.markConnected()
        assertEquals(now, o.connectedSinceMs.value)
        o.restoreConnectedSince(now + 50_000L) // never from the future
        assertEquals(now, o.connectedSinceMs.value)
    }

    @Test fun storeOnlyRestoresALiveRecentSession() {
        val t = 10_000_000_000L
        assertEquals(t - 5_000, SessionStartStore.restorable(t - 5_000, t, serviceAlive = true))
        assertEquals(0L, SessionStartStore.restorable(t - 5_000, t, serviceAlive = false))
        assertEquals(0L, SessionStartStore.restorable(0L, t, serviceAlive = true))
        assertEquals(0L, SessionStartStore.restorable(t + 1, t, serviceAlive = true))
        assertEquals(0L, SessionStartStore.restorable(t - SessionStartStore.MAX_AGE_MS - 1, t, serviceAlive = true))
    }

    @Test fun clockText() {
        assertEquals("00:00:00", sessionClockText(0L, 5_000L))
        assertEquals("01:01:05", sessionClockText(1_000L, 1_000L + 3_665_000L))
        assertEquals("00:00:00", sessionClockText(10_000L, 5_000L))
    }
}
