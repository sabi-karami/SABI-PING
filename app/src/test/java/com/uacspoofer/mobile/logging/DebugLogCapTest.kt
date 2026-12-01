package com.uacspoofer.mobile.logging

import org.junit.Assert.assertEquals
import org.junit.Test

class DebugLogCapTest {
    @Test fun debugLinesAreCappedOnlyWhileTheLiveLogIsClosed() {
        AppLogRepository.viewerOpen = false
        val t0 = 5_000_000_000L
        val admitted = (0 until 100).count { AppLogRepository.admitDebug(t0 + it) }
        assertEquals(40, admitted)
        // A new window admits again.
        assertEquals(true, AppLogRepository.admitDebug(t0 + 20_000L))
        AppLogRepository.viewerOpen = true
        assertEquals(100, (0 until 100).count { AppLogRepository.admitDebug(t0 + 20_001L + it) })
        AppLogRepository.viewerOpen = false
    }
}
