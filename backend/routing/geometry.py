from shapely import LineString

# Roughly 100 ft: invisible at trip scale, and shrinks long routes by more than 90%.
SIMPLIFY_TOLERANCE_DEG = 0.0003
# Routes within roughly one mile of each other count as the same road.
SAME_ROAD_TOLERANCE_DEG = 0.015


def simplify(points: list[tuple[float, float]]) -> LineString:
    return LineString(points).simplify(SIMPLIFY_TOLERANCE_DEG)


def shared_fraction(line: LineString, other: LineString) -> float:
    """Share of `line` that runs along the same roads as `other`, from 0 to 1."""
    if line.length == 0:
        return 1.0
    return line.intersection(other.buffer(SAME_ROAD_TOLERANCE_DEG)).length / line.length
