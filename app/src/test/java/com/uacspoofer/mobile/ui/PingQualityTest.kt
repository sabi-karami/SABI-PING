package com.uacspoofer.mobile.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class PingQualityTest {
    @Test fun thresholdsForIran() {
        assertEquals(PingQuality.GREAT, pingQuality(0))
        assertEquals(PingQuality.GREAT, pingQuality(299))
        assertEquals(PingQuality.GOOD, pingQuality(300))
        assertEquals(PingQuality.GOOD, pingQuality(599))
        assertEquals(PingQuality.GOOD, pingQuality(600))
        assertEquals(PingQuality.SLOW, pingQuality(999))
        assertEquals(PingQuality.BAD, pingQuality(1_000))
        assertEquals(PingQuality.BAD, pingQuality(4_500))
    }

    @Test fun timeoutIsRedAndUnmeasuredIsNeutral() {
        assertEquals(PingQuality.BAD, pingQuality(null, timedOut = true))
        assertEquals(PingQuality.UNKNOWN, pingQuality(null))
    }

    @Test fun neverRedBelow600() {
        for (ms in 0L..600L) assertNotEquals("ms=$ms", PingQuality.BAD, pingQuality(ms))
    }
}
