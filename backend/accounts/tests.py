"""Tests for single-owner authentication, recovery, and permission enforcement."""
from io import StringIO
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import OwnerProfile

User = get_user_model()


class OwnerAuthTests(APITestCase):
    def setUp(self):
        self.password = "PharmOwner!2026"
        call_command(
            "create_owner",
            username="shopowner",
            email="owner@medvaultrx.local",
            password=self.password,
            full_name="Dr. Rajesh Patel",
            pharmacy_name="MedVault Care Pharmacy",
            stdout=StringIO(),
        )
        self.owner = User.objects.get(username="shopowner")

    def test_create_owner_and_add_second_admin_with_full_access(self):
        # Duplicate username is ignored without --update
        out = StringIO()
        call_command(
            "create_owner",
            username="shopowner",
            email="owner@medvaultrx.local",
            password="AnotherStrong!Password1",
            stdout=out,
        )
        self.assertEqual(User.objects.filter(is_superuser=True).count(), 1)
        self.assertIn("already exists", out.getvalue())

        # Authenticated admin creates a second Admin account via API
        self.client.force_authenticate(user=self.owner)
        create_resp = self.client.post(
            reverse("admin-accounts-list"),
            {
                "username": "Harini@2007",
                "full_name": "Harini",
                "email": "harini@medvaultrx.local",
                "password": "Harini@86088",
                "confirm_password": "Harini@86088",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_resp.data["role"], "ADMIN")
        self.assertFalse(create_resp.data["is_primary_owner"])
        second_admin_id = create_resp.data["id"]

        # Primary Owner cannot be deleted (even by self)
        primary_self_del = self.client.delete(reverse("admin-accounts-detail", args=[self.owner.id]))
        self.assertEqual(primary_self_del.status_code, status.HTTP_403_FORBIDDEN)

        # New admin can log in and access admin routes as ADMIN / OWNER
        self.client.force_authenticate(user=None)
        login_resp = self.client.post(
            reverse("owner-login"),
            {"identifier": "Harini@2007", "password": "Harini@86088", "remember_me": True},
            format="json",
        )
        self.assertEqual(login_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(login_resp.data["owner"]["role"], "ADMIN / OWNER")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_resp.data['access']}")
        dash_resp = self.client.get(reverse("dashboard-overview"))
        self.assertEqual(dash_resp.status_code, status.HTTP_200_OK)

        # Secondary admin cannot delete self (400) and cannot disable or delete Primary Owner (403)
        sec_self_del = self.client.delete(reverse("admin-accounts-detail", args=[second_admin_id]))
        self.assertEqual(sec_self_del.status_code, status.HTTP_400_BAD_REQUEST)
        disable_primary = self.client.patch(
            reverse("admin-accounts-detail", args=[self.owner.id]),
            {"is_active": False},
            format="json",
        )
        self.assertEqual(disable_primary.status_code, status.HTTP_403_FORBIDDEN)
        del_primary = self.client.delete(reverse("admin-accounts-detail", args=[self.owner.id]))
        self.assertEqual(del_primary.status_code, status.HTTP_403_FORBIDDEN)

        # Primary Owner can disable and delete the secondary admin
        self.client.credentials()
        self.client.force_authenticate(user=self.owner)
        disable_second = self.client.patch(
            reverse("admin-accounts-detail", args=[second_admin_id]),
            {"is_active": False},
            format="json",
        )
        self.assertEqual(disable_second.status_code, status.HTTP_200_OK)
        self.assertFalse(disable_second.data["is_active"])
        del_second = self.client.delete(reverse("admin-accounts-detail", args=[second_admin_id]))
        self.assertEqual(del_second.status_code, status.HTTP_204_NO_CONTENT)

    def test_login_with_username_and_email_and_logout(self):
        url = reverse("owner-login")
        resp = self.client.post(
            url,
            {"identifier": "owner@medvaultrx.local", "password": self.password, "remember_me": True},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("access", resp.data)
        self.assertIn("refresh", resp.data)
        self.assertEqual(resp.data["owner"]["role"], "ADMIN / OWNER")

        # Profile requires authentication
        profile_url = reverse("owner-profile")
        self.assertEqual(self.client.get(profile_url).status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")
        prof_resp = self.client.get(profile_url)
        self.assertEqual(prof_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(prof_resp.data["pharmacy_name"], "MedVault Care Pharmacy")

        # Logout blacklists refresh token
        logout_resp = self.client.post(
            reverse("owner-logout"), {"refresh": resp.data["refresh"]}, format="json"
        )
        self.assertEqual(logout_resp.status_code, status.HTTP_200_OK)
        refresh_resp = self.client.post(
            reverse("token-refresh"), {"refresh": resp.data["refresh"]}, format="json"
        )
        self.assertEqual(refresh_resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_non_superuser_cannot_access_owner_routes(self):
        regular = User.objects.create_user(username="nonadmin", email="x@y.com", password="Password!234")
        self.client.force_authenticate(user=regular)
        resp = self.client.get(reverse("owner-profile"))
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_forgot_and_reset_password_flow(self):
        forgot_resp = self.client.post(
            reverse("forgot-password"), {"identifier": "shopowner"}, format="json"
        )
        self.assertEqual(forgot_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)
        body = mail.outbox[0].body
        otp = [tok for tok in body.split() if len(tok) == 6 and tok.isdigit()][0]

        reset_resp = self.client.post(
            reverse("reset-password"),
            {
                "identifier": "shopowner",
                "otp": otp,
                "new_password": "NewPharmPassword!2026",
                "confirm_password": "NewPharmPassword!2026",
            },
            format="json",
        )
        self.assertEqual(reset_resp.status_code, status.HTTP_200_OK)

        # Old password fails, new password works
        bad_login = self.client.post(
            reverse("owner-login"), {"identifier": "shopowner", "password": self.password}, format="json"
        )
        self.assertEqual(bad_login.status_code, status.HTTP_400_BAD_REQUEST)
        good_login = self.client.post(
            reverse("owner-login"),
            {"identifier": "shopowner", "password": "NewPharmPassword!2026"},
            format="json",
        )
        self.assertEqual(good_login.status_code, status.HTTP_200_OK)

    def test_ensure_owner_creates_when_empty_and_skips_when_present(self):
        out = StringIO()
        call_command("ensure_owner", auto=True, stdout=out)
        self.assertIn("already exists", out.getvalue())
        self.assertEqual(User.objects.filter(is_superuser=True).count(), 1)

        User.objects.filter(is_superuser=True).delete()
        out2 = StringIO()
        call_command("ensure_owner", auto=True, stdout=out2)
        self.assertIn("Primary Owner created", out2.getvalue())
        self.assertEqual(User.objects.filter(is_superuser=True).count(), 1)

    def test_ensure_local_env_generates_sqlite_env_when_missing(self):
        import os
        import tempfile
        from pathlib import Path
        from unittest.mock import patch
        from config.env_setup import ensure_local_env

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            clean_env = {k: v for k, v in os.environ.items() if k not in ("DJANGO_SECRET_KEY", "DJANGO_DEBUG")}
            with patch.dict(os.environ, clean_env, clear=True):
                created = ensure_local_env(tmp_path)
                self.assertTrue(created)
                env_text = (tmp_path / ".env").read_text(encoding="utf-8")
                self.assertIn("DB_ENGINE=sqlite", env_text)
                self.assertIn("DJANGO_SECRET_KEY=", env_text)
                self.assertFalse(ensure_local_env(tmp_path))
