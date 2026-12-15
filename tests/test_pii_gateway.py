"""Tests for zero-trust PII stripping and rehydration."""

import unittest

from legalai_mesh.pii_gateway import PiiGateway, SessionTokenMap


class PiiGatewayTests(unittest.TestCase):
    def test_redacts_justice_and_personal_identifiers_and_rehydrates(self) -> None:
        gateway = PiiGateway()
        session = SessionTokenMap()
        raw = (
            "Client Jane Doe (DOB: 04/12/1988, SSN 123-45-6789) has case SCR-765432 "
            "and booking BK-998877. Call 707-555-0199 or jane.doe@example.org."
        )

        result = gateway.redact(raw, session, known_names=["Jane Doe"])

        self.assertNotIn("Jane Doe", result.sanitized_text)
        self.assertNotIn("123-45-6789", result.sanitized_text)
        self.assertNotIn("SCR-765432", result.sanitized_text)
        self.assertNotIn("BK-998877", result.sanitized_text)
        self.assertNotIn("707-555-0199", result.sanitized_text)
        self.assertNotIn("jane.doe@example.org", result.sanitized_text)
        self.assertNotIn("04/12/1988", result.sanitized_text)
        self.assertIn("<PERSON_1>", result.sanitized_text)
        self.assertIn("<CASE_ID_1>", result.sanitized_text)

        restored = gateway.rehydrate(result.sanitized_text, session)
        self.assertEqual(restored, raw)

    def test_consistent_token_reuse_across_turns(self) -> None:
        gateway = PiiGateway()
        session = SessionTokenMap()
        first = gateway.redact("Case SCR-100200 hearing", session)
        second = gateway.redact("Update on SCR-100200", session)

        self.assertIn("<CASE_ID_1>", first.sanitized_text)
        self.assertIn("<CASE_ID_1>", second.sanitized_text)


if __name__ == "__main__":
    unittest.main()
