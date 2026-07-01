import unittest

from canonical_taxonomy import derive_canonical_taxonomy


class CanonicalTaxonomyTests(unittest.TestCase):
    def test_newtons_law_question_forces_general_science_mechanics(self):
        result = derive_canonical_taxonomy(
            "International Relations",
            "Diplomacy",
            "Which one among the following statements qualitatively explains the second law of motion? The rate of change of momentum of a body is equal to the applied force.",
        )
        self.assertEqual(result["canonical_subject"], "Science & Technology")
        self.assertEqual(result["canonical_topic_family"], "Mechanics")

    def test_carrom_inertia_question_forces_general_science_mechanics(self):
        result = derive_canonical_taxonomy(
            "International Relations",
            "Bilateral Relations",
            "A fast-moving carrom striker displaces only the bottom carrom coin from the carrom coin pile.",
        )
        self.assertEqual(result["canonical_subject"], "Science & Technology")
        self.assertEqual(result["canonical_topic_family"], "Mechanics")

    def test_telescope_lens_question_forces_general_science_optics(self):
        result = derive_canonical_taxonomy(
            "General Knowledge",
            "General",
            "In a simple astronomical telescope, the objective and the eyepiece used respectively are convergent lenses.",
        )
        self.assertEqual(result["canonical_subject"], "Science & Technology")
        self.assertEqual(result["canonical_topic_family"], "Optics")

    def test_polity_force_phrase_does_not_fall_into_mechanics(self):
        result = derive_canonical_taxonomy(
            "Polity",
            "Parliament",
            "Which constitutional amendment came into force in the year 1976?",
        )
        self.assertEqual(result["canonical_subject"], "Polity")
        self.assertEqual(result["canonical_topic_family"], "Constitutional Development")

    def test_current_affairs_light_phrase_does_not_fall_into_optics(self):
        result = derive_canonical_taxonomy(
            "Current Affairs",
            "Domestic Affairs",
            "In the light of recent judicial developments, which statement is correct?",
        )
        self.assertEqual(result["canonical_subject"], "Current Affairs")
        self.assertEqual(result["canonical_topic_family"], "Domestic Affairs")

    def test_bharatiya_nyaya_topic_forces_polity_not_mechanics(self):
        result = derive_canonical_taxonomy(
            "Science & Technology",
            "Mechanics",
            "Criminal Laws",
        )
        self.assertEqual(result["canonical_subject"], "Polity")
        self.assertEqual(result["canonical_topic_family"], "Criminal Laws")

    def test_bharatiya_sakshya_topic_forces_polity_not_mechanics(self):
        result = derive_canonical_taxonomy(
            "Science & Technology",
            "Mechanics",
            "Legal Terminology",
        )
        self.assertEqual(result["canonical_subject"], "Polity")
        self.assertEqual(result["canonical_topic_family"], "Criminal Laws")

    def test_government_order_topic_forces_polity_not_mechanics(self):
        result = derive_canonical_taxonomy(
            "Science & Technology",
            "Mechanics",
            "Government Orders",
        )
        self.assertEqual(result["canonical_subject"], "Polity")
        self.assertEqual(result["canonical_topic_family"], "Government Orders")

    def test_government_of_india_act_topic_forces_polity_not_mechanics(self):
        result = derive_canonical_taxonomy(
            "Science & Technology",
            "Mechanics",
            "Government of India Act 1935",
        )
        self.assertEqual(result["canonical_subject"], "Polity")
        self.assertEqual(result["canonical_topic_family"], "Government of India Act 1935")

    def test_maharatna_companies_question_forces_economy_industry(self):
        result = derive_canonical_taxonomy(
            "Economy",
            "Infrastructure & Industry",
            "Maharatna companies",
        )
        self.assertEqual(result["canonical_subject"], "Economy")
        self.assertEqual(result["canonical_topic_family"], "Industries & Industrial Policy")

    def test_maharatna_companies_ai_history_misclassification_overridden_to_economy(self):
        result = derive_canonical_taxonomy(
            "History",
            "Indus Valley Civilization",
            "Which of the following is a Maharatna company? Options: A. NTPC B. ONGC C. BHEL D. All of the above",
        )
        self.assertEqual(result["canonical_subject"], "Economy")
        self.assertEqual(result["canonical_topic_family"], "Industries & Industrial Policy")

    def test_ap_history_alias_becomes_first_class_topic(self):
        result = derive_canonical_taxonomy("General Knowledge", "AP History", "Satavahanas")
        self.assertEqual(result["canonical_subject"], "History")
        self.assertEqual(result["canonical_topic_family"], "Andhra Pradesh History")
        self.assertEqual(result["canonical_subtopic_family"], "Satavahanas")

    def test_ap_culture_is_not_flattened_to_generic_art_and_culture(self):
        result = derive_canonical_taxonomy("History", "Andhra Pradesh Culture", "Kuchipudi")
        self.assertEqual(result["canonical_subject"], "History")
        self.assertEqual(result["canonical_topic_family"], "Andhra Pradesh Culture")

    def test_ap_geography_is_preserved(self):
        result = derive_canonical_taxonomy("Geography", "Andhra Pradesh Geography", "Rivers")
        self.assertEqual(result["canonical_topic_family"], "Andhra Pradesh Geography")

    def test_ap_economy_is_preserved(self):
        result = derive_canonical_taxonomy("Economy", "Andhra Pradesh Economy", "State Budget")
        self.assertEqual(result["canonical_topic_family"], "Andhra Pradesh Economy")

    def test_telangana_economy_survives_generic_budget_rule(self):
        result = derive_canonical_taxonomy("Economy", "Telangana Economy", "State Budget")
        self.assertEqual(result["canonical_subject"], "Economy")
        self.assertEqual(result["canonical_topic_family"], "Telangana Economy")
        self.assertEqual(result["canonical_subtopic_family"], "State Budget")

    def test_telangana_geography_survives_generic_river_rule(self):
        result = derive_canonical_taxonomy("Geography", "Telangana Geography", "Rivers")
        self.assertEqual(result["canonical_topic_family"], "Telangana Geography")

    def test_state_polity_topic_corrects_wrong_subject(self):
        result = derive_canonical_taxonomy(
            "General Knowledge", "Andhra Pradesh Polity", "State Legislature"
        )
        self.assertEqual(result["canonical_subject"], "Polity")
        self.assertEqual(result["canonical_topic_family"], "Andhra Pradesh Polity & Governance")


if __name__ == "__main__":
    unittest.main()
