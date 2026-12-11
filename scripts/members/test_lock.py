import unittest

from lock import clean


class VaultPrivacyTest(unittest.TestCase):
    def test_only_explicit_consent_includes_an_address(self):
        for flag in (None, False, "false", "true", 1, True):
            with self.subTest(flag=flag):
                row = {
                    "email": "primary@example.org",
                    "email_visible": flag,
                    "secondary_emails": [{"address": "other@example.org", "visible": flag}],
                }
                member = clean({"researchers": [row]})["researchers"][0]
                self.assertEqual(member.get("email"), row["email"] if flag is True else None)
                self.assertEqual(member["secondary_emails"], [{"address": "other@example.org"}] if flag is True else [])

    def test_unlisted_fields_stay_private_at_every_level(self):
        note = {"private_notes": "private"}
        data = {
            **note,
            "projects": [{**note, "title": "Test", "links": [{**note, "url": "https://example.org/"}]}],
            "papers": [{**note, "title": "Paper"}],
            "researchers": [{**note, "secondary_emails": [{**note, "visible": True, "address": "a@example.org"}]}],
        }
        exported = clean(data)
        self.assertNotIn("private", str(exported))
        self.assertEqual(exported["projects"][0]["links"], [{"url": "https://example.org/"}])

    def test_nested_private_records_cannot_pass_as_display_text(self):
        with self.assertRaises(ValueError):
            clean({"projects": [{"people": [{"name": "Test", "notes": "private"}]}]})
        with self.assertRaises(ValueError):
            clean({"researchers": [{"name": {"notes": "private"}}]})
