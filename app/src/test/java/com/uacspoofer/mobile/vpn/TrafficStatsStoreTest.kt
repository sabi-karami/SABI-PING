package com.uacspoofer.mobile.vpn

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

class TrafficStatsStoreTest {
    @Before
    fun setUp() = TrafficStatsStore.reset()

    @After
    fun tearDown() {
        TrafficStatsStore.monthlySink = null
        TrafficStatsStore.reset()
    }

    private val now get() = TrafficStatsStore.stats.value

    @Test
    fun mapsTunTxToUploadAndRxToDownloadAndCountsFromSessionStart() {
        TrafficStatsStore.update(TunStats(3, 2_000, 4, 8_000), 1_000)
        TrafficStatsStore.update(TunStats(5, 5_000, 8, 14_000), 2_000)
        assertEquals(5_000, now.uploadBytes)
        assertEquals(14_000, now.downloadBytes)
        assertEquals(3_000, now.uploadBytesPerSecond)
        assertEquals(6_000, now.downloadBytesPerSecond)
    }

    @Test
    fun speedUsesMeasuredElapsedTime() {
        TrafficStatsStore.update(TunStats(0, 0, 0, 1), 10_000)
        TrafficStatsStore.update(TunStats(0, 0, 0, 1 + 50_000), 15_000) // 5 s later
        assertEquals(10_000, now.downloadBytesPerSecond)
        // A second reading too close to measure keeps the last speed instead of spiking.
        TrafficStatsStore.update(TunStats(0, 0, 0, 1 + 60_000), 15_100)
        assertEquals(10_000, now.downloadBytesPerSecond)
        assertEquals(60_001, now.downloadBytes)
    }

    @Test
    fun engineRestartKeepsTotalsMonotonic() {
        TrafficStatsStore.update(TunStats(3, 20_000, 4, 80_000), 1_000)
        // Engine restarted: its counter starts over at a lower value.
        TrafficStatsStore.update(TunStats(1, 100, 1, 200), 2_000)
        assertEquals(20_100, now.uploadBytes)
        assertEquals(80_200, now.downloadBytes)
        assertEquals(100, now.uploadBytesPerSecond)
        assertEquals(200, now.downloadBytesPerSecond)
    }

    @Test
    fun announcedRestartCountsTheNewCounterEvenWhenItIsAlreadyHigher() {
        TrafficStatsStore.update(TunStats(0, 1_000, 0, 1_000), 1_000)
        TrafficStatsStore.sourceRestarted()
        TrafficStatsStore.update(TunStats(0, 5_000, 0, 9_000), 2_000)
        assertEquals(6_000, now.uploadBytes)
        assertEquals(10_000, now.downloadBytes)
    }

    @Test
    fun zeroReadingBetweenRestartsIsNotDoubleCounted() {
        TrafficStatsStore.update(TunStats(0, 4_000, 0, 9_000), 1_000)
        TrafficStatsStore.update(TunStats.ZERO, 2_000) // relay briefly not running
        TrafficStatsStore.update(TunStats(0, 4_500, 0, 9_500), 3_000)
        assertEquals(4_500, now.uploadBytes)
        assertEquals(9_500, now.downloadBytes)
    }

    @Test
    fun appWideCounterStartsFromABaselineAndIsNeverCountedWhole() {
        TrafficStatsStore.update(TunStats(0, 7_000_000, 0, 9_000_000), 1_000, countFromZero = false)
        assertEquals(0, now.downloadBytes)
        TrafficStatsStore.update(TunStats(0, 7_001_000, 0, 9_004_000), 2_000, countFromZero = false)
        assertEquals(1_000, now.uploadBytes)
        assertEquals(4_000, now.downloadBytes)
        TrafficStatsStore.sourceRestarted()
        TrafficStatsStore.update(TunStats(0, 7_002_000, 0, 9_005_000), 3_000, countFromZero = false)
        assertEquals(4_000, now.downloadBytes)
    }

    @Test
    fun resetStartsANewSession() {
        TrafficStatsStore.update(TunStats(0, 10, 0, 20), 1_000)
        TrafficStatsStore.reset()
        assertEquals(TrafficStats(), now)
        TrafficStatsStore.update(TunStats(0, 5, 0, 6), 2_000)
        assertEquals(5, now.uploadBytes)
    }

    @Test
    fun dailyAndMonthlyGetExactlyTheSessionDeltas() {
        val captured = mutableListOf<Pair<Long, Long>>()
        TrafficStatsStore.monthlySink = { up, down -> captured += up to down }
        TrafficStatsStore.update(TunStats(1, 1_000, 1, 4_000), 1_000)
        TrafficStatsStore.update(TunStats(2, 2_500, 3, 7_000), 2_000)
        TrafficStatsStore.update(TunStats(1, 300, 1, 400), 3_000) // restart
        assertEquals(listOf(1_000L to 4_000L, 1_500L to 3_000L, 300L to 400L), captured)
        assertEquals(captured.sumOf { it.first }, now.uploadBytes)
        assertEquals(captured.sumOf { it.second }, now.downloadBytes)
    }
}
