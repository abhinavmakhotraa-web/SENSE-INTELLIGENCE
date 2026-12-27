# Optimization Scenarios

## Current scope

The first optimization workspace provides a transparent, user-defined what-if scenario. It is intentionally not presented as an autonomous optimizer or as proof that a reduction target is technically achievable.

The scenario baseline is calculated from persisted `uploaded` and `user_entered` consumption records for one organization, facility, resource, unit, and date range. At least seven days with measurements are required. Mixed units are rejected.

## Calculation

Given measured baseline consumption (B), user-entered reduction target (r), and optional user-entered unit cost (c):

- Estimated reduction = (B 	imes r / 100)
- Scenario remaining consumption = (B - (B 	imes r / 100))
- Estimated cost saving = estimated reduction (	imes c), when unit cost is supplied

The reduction target is limited to 0–20% as a scenario guardrail, not as a claim about feasible savings. The cost estimate uses the supplied unit cost and does not model tariff tiers, demand charges, taxes, or other billing rules.

## API

- `POST /api/v1/analytics/optimization/scenario` accepts facility, resource, date range, target reduction, and optional unit cost/currency.
- `GET /api/v1/analytics/optimization/scenario/{run_id}` retrieves a saved scenario.

Both endpoints require a bearer token and `X-Organization-ID`. Creation requires owner, admin, or analyst role; retrieval is organization-scoped.

## Safety and future work

A scenario does not change equipment settings, issue control commands, or guarantee achievable savings. Before recommending actual interventions, future releases must incorporate production-normalized intensity, department constraints, operating schedules, tariffs, validated reduction bounds, uncertainty, and human approval. Those inputs must be sourced from real records or explicitly entered assumptions rather than inferred from missing data.
