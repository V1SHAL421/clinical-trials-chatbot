import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from langchain.tools import tool
from typing import Optional
import pandas as pd

BASE_URL = "https://clinicaltrials.gov/api/v2"

HEADERS = {
    "User-Agent": "Pharosyn/1.0 (clinical trial research tool; contact: research@pharosyn.app)",
    "Accept": "application/json",
}

def _session() -> requests.Session:
    """Return a requests session with retry logic for transient failures."""
    session = requests.Session()
    retry = Retry(
        total=4,
        backoff_factor=1.5,
        status_forcelist=[403, 429, 500, 502, 503, 504],
        allowed_methods=["GET"],
        raise_on_status=False,
    )
    adapter = HTTPAdapter(max_retries=retry)
    session.mount("https://", adapter)
    session.headers.update(HEADERS)
    return session

# Phase values accepted by the API filter
VALID_PHASES = {
    "phase 1": "PHASE1",
    "phase 2": "PHASE2",
    "phase 3": "PHASE3",
    "phase 4": "PHASE4",
    "early phase 1": "EARLY_PHASE1",
    "na": "NA",
}

VALID_STATUSES = {
    "recruiting": "RECRUITING",
    "completed": "COMPLETED",
    "not yet recruiting": "NOT_YET_RECRUITING",
    "active not recruiting": "ACTIVE_NOT_RECRUITING",
    "terminated": "TERMINATED",
    "withdrawn": "WITHDRAWN",
    "suspended": "SUSPENDED",
}


@tool
def search_clinical_trials(
    condition: str,
    phase: Optional[str] = None,
    status: Optional[str] = None,
    intervention: Optional[str] = None,
    page_size: int = 5,
) -> str:
    """Search for clinical trials on ClinicalTrials.gov.

    Args:
        condition: Disease or condition to search for (e.g. 'obesity', 'type 2 diabetes').
        phase: Trial phase — one of: 'PHASE1', 'PHASE2', 'PHASE3', 'PHASE4', 'EARLY_PHASE1', 'NA'.
               Leave blank to include all phases.
        status: Recruitment status — one of: 'RECRUITING', 'COMPLETED', 'NOT_YET_RECRUITING',
                'ACTIVE_NOT_RECRUITING', 'TERMINATED'. Leave blank for all statuses.
        intervention: Specific drug or intervention to filter by (e.g. 'semaglutide', 'placebo').
        page_size: Number of results to return (1–20). Defaults to 5.

    Returns:
        Formatted summary of matching clinical trials.
    """
    params: dict = {
        "query.cond": condition,
        "pageSize": min(max(page_size, 1), 20),
        "format": "json",
    }

    if status:
        params["filter.overallStatus"] = status.upper()
    if phase:
        params["filter.advanced"] = f"AREA[Phase]{phase.upper()}"
    if intervention:
        params["query.intr"] = intervention

    try:
        resp = _session().get(f"{BASE_URL}/studies", params=params, timeout=30)
        resp.raise_for_status()
        data = resp.json()
    except requests.HTTPError as e:
        return f"API error {e.response.status_code}: {e.response.text[:200]}"
    except Exception as e:
        return f"Request failed: {e}"

    studies = data.get("studies", [])
    total = data.get("totalCount", 0)

    if not studies:
        return f"No trials found for '{condition}' with the given filters."

    # Collect data for DataFrame
    trials_data = []
    for study in studies:
        p = study.get("protocolSection", {})
        id_mod = p.get("identificationModule", {})
        status_mod = p.get("statusModule", {})
        design_mod = p.get("designModule", {})
        sponsor_mod = p.get("sponsorCollaboratorsModule", {})
        cond_mod = p.get("conditionsModule", {})

        nct_id = id_mod.get("nctId", "N/A")
        title = id_mod.get("briefTitle", "N/A")
        overall_status = status_mod.get("overallStatus", "N/A")
        phases = design_mod.get("phases", [])
        phase_str = ", ".join(phases) if phases else "N/A"
        sponsor = sponsor_mod.get("leadSponsor", {}).get("name", "N/A")
        conditions = cond_mod.get("conditions", [])
        conditions_str = ", ".join(conditions[:3]) if conditions else "N/A"
        enrollment = design_mod.get("enrollmentInfo", {}).get("count", "N/A")

        trials_data.append({
            "NCT ID": nct_id,
            "Title": title,
            "Status": overall_status,
            "Phase": phase_str,
            "Sponsor": sponsor,
            "Conditions": conditions_str,
            "Enrollment": enrollment,
        })

    df = pd.DataFrame(trials_data)
    return f"**{total:,} total trials found** — showing {len(studies)}:\n\n{df.to_markdown(index=False)}"


@tool
def get_trial_details(nct_id: str) -> str:
    """Get comprehensive details about a specific clinical trial by its NCT ID.

    Args:
        nct_id: The NCT identifier (e.g. 'NCT06973720'). Case-insensitive.

    Returns:
        Detailed structured information about the trial including sponsor, endpoints,
        interventions, eligibility, and timeline.
    """
    nct_id = nct_id.strip().upper()

    try:
        resp = _session().get(f"{BASE_URL}/studies/{nct_id}", timeout=30)
        resp.raise_for_status()
        data = resp.json()
    except requests.HTTPError as e:
        return f"API error {e.response.status_code}: trial '{nct_id}' may not exist."
    except Exception as e:
        return f"Request failed: {e}"

    p = data.get("protocolSection", {})

    id_mod = p.get("identificationModule", {})
    status_mod = p.get("statusModule", {})
    design_mod = p.get("designModule", {})
    sponsor_mod = p.get("sponsorCollaboratorsModule", {})
    cond_mod = p.get("conditionsModule", {})
    desc_mod = p.get("descriptionModule", {})
    eligibility_mod = p.get("eligibilityModule", {})
    outcomes_mod = p.get("outcomesModule", {})
    arms_mod = p.get("armsInterventionsModule", {})

    nct = id_mod.get("nctId", nct_id)
    title = id_mod.get("officialTitle") or id_mod.get("briefTitle", "N/A")
    overall_status = status_mod.get("overallStatus", "N/A")
    start_date = status_mod.get("startDateStruct", {}).get("date", "N/A")
    primary_completion = status_mod.get("primaryCompletionDateStruct", {}).get("date", "N/A")
    study_completion = status_mod.get("completionDateStruct", {}).get("date", "N/A")

    phases = design_mod.get("phases", [])
    phase_str = ", ".join(phases) if phases else "N/A"
    study_type = design_mod.get("studyType", "N/A")
    enrollment_info = design_mod.get("enrollmentInfo", {})
    enrollment = f"{enrollment_info.get('count', 'N/A')} ({enrollment_info.get('type', '')})"

    sponsor = sponsor_mod.get("leadSponsor", {})
    sponsor_name = sponsor.get("name", "N/A")
    sponsor_class = sponsor.get("class", "N/A")
    collaborators = [c.get("name") for c in sponsor_mod.get("collaborators", [])]

    conditions = cond_mod.get("conditions", [])
    brief_summary = desc_mod.get("briefSummary", "N/A")

    gender = eligibility_mod.get("sex", "N/A")
    min_age = eligibility_mod.get("minimumAge", "N/A")
    max_age = eligibility_mod.get("maximumAge", "N/A")

    primary_outcomes = outcomes_mod.get("primaryOutcomes", [])
    secondary_outcomes = outcomes_mod.get("secondaryOutcomes", [])
    interventions = arms_mod.get("interventions", [])

    out = [
        f"## {title}",
        f"",
        f"**NCT ID:** `{nct}` | **Status:** {overall_status} | **Phase:** {phase_str}",
        f"**Study Type:** {study_type} | **Enrollment:** {enrollment}",
        f"",
        f"### Timeline",
        f"- Start: {start_date}",
        f"- Primary Completion: {primary_completion}",
        f"- Study Completion: {study_completion}",
        f"",
        f"### Sponsor",
        f"- Lead: **{sponsor_name}** ({sponsor_class})",
    ]

    if collaborators:
        out.append(f"- Collaborators: {', '.join(collaborators[:5])}")

    out += [
        f"",
        f"### Conditions",
        f"{', '.join(conditions)}",
        f"",
        f"### Summary",
        brief_summary[:600] + ("..." if len(brief_summary) > 600 else ""),
    ]

    if primary_outcomes:
        out.append(f"\n### Primary Endpoints")
        primary_data = []
        for o in primary_outcomes:
            primary_data.append({
                "Measure": o.get("measure", "N/A"),
                "Time Frame": o.get("timeFrame", "N/A"),
                "Description": o.get("description", "N/A")[:100] + ("..." if len(o.get("description", "")) > 100 else ""),
            })
        df_primary = pd.DataFrame(primary_data)
        out.append(f"\n{df_primary.to_markdown(index=False)}")

    if secondary_outcomes:
        out.append(f"\n### Secondary Endpoints")
        secondary_data = []
        for o in secondary_outcomes:
            secondary_data.append({
                "Measure": o.get("measure", "N/A"),
                "Time Frame": o.get("timeFrame", "N/A"),
                "Description": o.get("description", "N/A")[:100] + ("..." if len(o.get("description", "")) > 100 else ""),
            })
        df_secondary = pd.DataFrame(secondary_data)
        out.append(f"\n{df_secondary.to_markdown(index=False)}")

    if interventions:
        out.append(f"\n### Interventions")
        intervention_data = []
        for iv in interventions:
            intervention_data.append({
                "Name": iv.get("name", "N/A"),
                "Type": iv.get("type", "N/A"),
                "Description": iv.get("description", "N/A")[:100] + ("..." if len(iv.get("description", "")) > 100 else ""),
            })
        df_interventions = pd.DataFrame(intervention_data)
        out.append(f"\n{df_interventions.to_markdown(index=False)}")

    out += [
        f"",
        f"### Eligibility",
        f"- Sex: {gender} | Age: {min_age} – {max_age}",
        f"",
        f"[View on ClinicalTrials.gov](https://clinicaltrials.gov/study/{nct})",
    ]

    return "\n".join(out)
