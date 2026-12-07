import CoreGraphics
import Foundation

extension ScheduleOverlayTiming {
    /// `block`, read with `theirs` bells, moved onto `mine`. The course keeps
    /// its real clock times so its card, quick look and 「TA 此刻」 read them.
    static func remap(_ block: NativeScheduleCourseBlock, theirs: [Period], mine: [Period]) -> NativeScheduleCourseBlock {
        guard !sameBells(theirs, mine) else { return block }
        let course = block.course
        let start = course.customStartTime.flatMap(minutes)
            ?? theirs.first { $0.number == block.courseStartSlot }?.start
        let end = course.customEndTime.flatMap(minutes)
            ?? theirs.first { $0.number == block.courseEndSlot }?.end
        guard let start, let end, end > start, let placed = place(start: start, end: end, on: mine) else { return block }
        var moved = NativeScheduleCourseBlock(
            id: block.id, course: course.withClock(start: clock(start), end: clock(end)),
            bigSlot: (placed.start + 1) / 2, startSlot: placed.start, endSlot: placed.end, lane: block.lane
        )
        moved.owner = block.owner
        moved.together = block.together
        moved.clockShift = shift(start: start, placedStart: placed.start, on: mine)
        return moved
    }

    /// How far, in rows, a class starting at `start` sits off the top of the
    /// user's period `placedStart`, at most a third of a row either way. A
    /// start inside a break counts as the next period's top.
    static func shift(start: Int, placedStart: Int, on mine: [Period]) -> CGFloat {
        guard let last = mine.last else { return 0 }
        var position = CGFloat(last.number)
        for period in mine {
            if start < period.start { position = CGFloat(period.number - 1); break }
            if start < period.end {
                position = CGFloat(period.number - 1)
                    + CGFloat(start - period.start) / CGFloat(max(1, period.end - period.start))
                break
            }
        }
        return min(max(position - CGFloat(placedStart - 1), -1.0 / 3), 1.0 / 3)
    }

    /// Cards shifted each on its own can meet when two classes in a row shift
    /// towards each other. In period order, a later class starts no higher than
    /// the bottom of an earlier one (classes side by side do not bind), and one
    /// pushed past the last row pulls the earlier ones back up with it.
    static func settle(_ blocks: [NativeScheduleCourseBlock], slotCount: Int) -> [NativeScheduleCourseBlock] {
        guard blocks.contains(where: { $0.clockShift != 0 }) else { return blocks }
        var ordered = blocks.enumerated().sorted { ($0.element.startSlot, $0.element.endSlot) < ($1.element.startSlot, $1.element.endSlot) }
        func top(_ block: NativeScheduleCourseBlock) -> CGFloat { CGFloat(block.startSlot - 1) + block.clockShift }
        func rows(_ block: NativeScheduleCourseBlock) -> CGFloat { CGFloat(block.endSlot - block.startSlot + 1) }
        for index in ordered.indices {
            var y = top(ordered[index].element)
            for earlier in ordered.indices where ordered[earlier].element.endSlot < ordered[index].element.startSlot {
                y = max(y, top(ordered[earlier].element) + rows(ordered[earlier].element))
            }
            ordered[index].element.clockShift = y - CGFloat(ordered[index].element.startSlot - 1)
        }
        for index in ordered.indices.reversed() {
            var y = min(top(ordered[index].element), CGFloat(slotCount) - rows(ordered[index].element))
            for later in ordered.indices where ordered[index].element.endSlot < ordered[later].element.startSlot {
                y = min(y, top(ordered[later].element) - rows(ordered[index].element))
            }
            ordered[index].element.clockShift = max(0, y) - CGFloat(ordered[index].element.startSlot - 1)
        }
        var result = blocks
        for item in ordered { result[item.offset] = item.element }
        return result
    }
}
