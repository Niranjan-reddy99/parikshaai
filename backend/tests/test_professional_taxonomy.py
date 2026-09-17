import unittest
from canonical_taxonomy import derive_canonical_taxonomy, canonical_subject_family, canonical_topic_family


class ProfessionalTaxonomyTests(unittest.TestCase):
    def test_polity_topic_consolidation_supreme_court_to_judiciary(self):
        result = derive_canonical_taxonomy("Polity", "Supreme Court", "Jurisdiction of Supreme Court")
        self.assertEqual(result["canonical_subject"], "Polity")
        self.assertEqual(result["canonical_topic_family"], "Judiciary")

    def test_polity_topic_consolidation_panchayati_raj_to_local_govt(self):
        result = derive_canonical_taxonomy("Polity", "Panchayati Raj", "73rd Constitutional Amendment")
        self.assertEqual(result["canonical_subject"], "Polity")
        self.assertEqual(result["canonical_topic_family"], "Local Government & Panchayati Raj")

    def test_polity_topic_consolidation_fundamental_duties(self):
        result = derive_canonical_taxonomy("Polity", "Fundamental Duties", "Article 51A")
        self.assertEqual(result["canonical_subject"], "Polity")
        self.assertEqual(result["canonical_topic_family"], "Fundamental Rights & Duties")

    def test_census_sex_ratio_does_not_fall_into_math_ratio_and_proportion(self):
        result = derive_canonical_taxonomy(
            "Geography",
            "Population & Urbanization",
            "As per the 2011 census, which of the following states recorded lowest sex ratio in India?"
        )
        self.assertEqual(result["canonical_subject"], "Geography")
        self.assertEqual(result["canonical_topic_family"], "Population, Urbanization & Demography")

    def test_metal_reactivity_series_does_not_fall_into_csat_series(self):
        result = derive_canonical_taxonomy(
            "Science & Technology",
            "Chemistry",
            "Which of the following is least reactive metal according to the chemical reactivity series?"
        )
        self.assertEqual(result["canonical_subject"], "Science & Technology")
        self.assertEqual(result["canonical_topic_family"], "Chemistry")

    def test_ancient_history_unification(self):
        result = derive_canonical_taxonomy("History", "Ancient Indian History", "Vedic literature")
        self.assertEqual(result["canonical_subject"], "History")
        self.assertEqual(result["canonical_topic_family"], "Ancient History")

    def test_geography_rivers_unification(self):
        result = derive_canonical_taxonomy("Geography", "Rivers & Water Bodies", "Godavari river basin")
        self.assertEqual(result["canonical_subject"], "Geography")
        self.assertEqual(result["canonical_topic_family"], "Drainage System & Water Bodies")

    def test_environment_pollution_unification(self):
        result = derive_canonical_taxonomy("Environment", "Pollution", "Air quality index")
        self.assertEqual(result["canonical_subject"], "Environment")
        self.assertEqual(result["canonical_topic_family"], "Environmental Pollution & Degradation")

    def test_general_awareness_heritage_unification(self):
        result = derive_canonical_taxonomy("General Awareness", "Indian Heritage", "Classical dance forms of India")
        self.assertEqual(result["canonical_subject"], "General Awareness")
        self.assertEqual(result["canonical_topic_family"], "Indian Heritage & Culture")


if __name__ == "__main__":
    unittest.main()
