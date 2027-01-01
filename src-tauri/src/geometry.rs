//! Where the window was, and where it fits now.

use serde::{Deserialize, Serialize};

/// A rectangle in physical pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Placement {
    pub rect: Rect,
    pub maximized: bool,
}

impl Rect {
    fn overlap(&self, other: &Rect) -> i64 {
        let span = |a: i32, a_size: u32, b: i32, b_size: u32| {
            let end = (i64::from(a) + i64::from(a_size)).min(i64::from(b) + i64::from(b_size));
            (end - i64::from(a.max(b))).max(0)
        };
        span(self.x, self.width, other.x, other.width)
            * span(self.y, self.height, other.y, other.height)
    }
}

/// Returns the place for a window so that it lies completely in the usable part of a screen.
/// The first area is that of the main screen.
pub fn fit(wanted: Rect, areas: &[Rect]) -> Rect {
    let Some(main) = areas.first() else {
        return wanted;
    };
    let visible = areas.iter().filter(|area| wanted.overlap(area) > 0);
    let area = visible
        .max_by_key(|area| wanted.overlap(area))
        .unwrap_or(main);
    let (width, height) = (wanted.width.min(area.width), wanted.height.min(area.height));
    Rect {
        x: wanted.x.clamp(area.x, area.x + (area.width - width) as i32),
        y: wanted
            .y
            .clamp(area.y, area.y + (area.height - height) as i32),
        width,
        height,
    }
}

/// Returns a window of the given size in the middle of an area, made smaller if necessary.
pub fn center(width: u32, height: u32, area: Rect) -> Rect {
    let (width, height) = (
        width.min(area.width / 10 * 9),
        height.min(area.height / 10 * 9),
    );
    Rect {
        x: area.x + ((area.width - width) / 2) as i32,
        y: area.y + ((area.height - height) / 2) as i32,
        width,
        height,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const fn rect(x: i32, y: i32, width: u32, height: u32) -> Rect {
        Rect {
            x,
            y,
            width,
            height,
        }
    }
    const MAIN: Rect = rect(0, 0, 1024, 728);
    const RIGHT: Rect = rect(1024, -200, 1920, 1040);

    #[test]
    fn a_window_that_fits_stays_where_it_was() {
        assert_eq!(
            fit(rect(100, 50, 800, 600), &[MAIN, RIGHT]),
            rect(100, 50, 800, 600)
        );
        assert_eq!(
            fit(rect(1100, -150, 800, 600), &[MAIN, RIGHT]),
            rect(1100, -150, 800, 600)
        );
    }

    #[test]
    fn a_window_that_is_too_big_shrinks_to_the_usable_area() {
        assert_eq!(fit(rect(0, 0, 3000, 2000), &[MAIN]), MAIN);
    }

    #[test]
    fn a_window_that_sticks_out_is_moved_inside() {
        assert_eq!(
            fit(rect(500, 400, 800, 600), &[MAIN]),
            rect(224, 128, 800, 600)
        );
        assert_eq!(
            fit(rect(-300, -50, 800, 600), &[MAIN]),
            rect(0, 0, 800, 600)
        );
    }

    #[test]
    fn a_window_on_a_screen_that_is_gone_moves_to_the_main_one() {
        assert_eq!(
            fit(rect(1500, 300, 800, 600), &[MAIN]),
            rect(224, 128, 800, 600)
        );
    }

    #[test]
    fn nothing_changes_when_the_screens_are_unknown() {
        assert_eq!(fit(rect(5, 6, 700, 800), &[]), rect(5, 6, 700, 800));
    }

    #[test]
    fn a_new_window_is_centered_and_never_covers_the_whole_screen() {
        assert_eq!(
            center(1000, 700, rect(0, 0, 1920, 1040)),
            rect(460, 170, 1000, 700)
        );
        let small = center(1000, 700, MAIN);
        assert!(
            small.height < MAIN.height && small.width < MAIN.width,
            "{small:?}"
        );
        assert_eq!(fit(small, &[MAIN]), small);
    }
}
