package dev.quantti.fplassistant.squad;

import java.util.Map;

import dev.quantti.fplassistant.tools.ExpectedPoints;
import dev.quantti.fplassistant.tools.MinutesModel;
import dev.quantti.fplassistant.tools.RankingMetrics;

/** One purchasable player, with ability and current-evidence checks kept separate. */
public record SquadCandidate(
        int elementId,
        String webName,
        String fullName,
        String club,
        String clubShort,
        int elementType,
        int nowCost,
        double ownership,
        String status,
        String news,
        int teamId,
        Map<String, Object> metrics,
        Tier tier,
        RankingMetrics.MinutesWindow minutesWindow,
        MinutesModel.Eligibility eligibility
) {

    /** Ability controls scoring; eligibility enforces availability and complete current evidence. */
    public enum Tier { RANKABLE, BODY }

    public boolean isDoubtful() {
        return "d".equals(status);
    }

    public boolean mayStart() {
        return startingRestriction() == null;
    }

    String startingRestriction() {
        if (eligibility != MinutesModel.Eligibility.ELIGIBLE) {
            return eligibility.reason();
        }
        if (tier != Tier.RANKABLE) {
            return "no rankable ability record";
        }
        boolean recentSixty = minutesWindow != null && minutesWindow.recentFixtures().stream()
                .anyMatch(fixture -> fixture.minutes() != null && fixture.minutes() >= 60);
        if (!recentSixty) {
            return "no 60-minute outing in the last five recorded club matches";
        }
        return ExpectedPoints.hasProjection(metrics) ? null : "insufficient evidence to project points";
    }
}
