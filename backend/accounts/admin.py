from django.contrib import admin
from .models import OwnerProfile, PasswordResetToken

admin.site.register(OwnerProfile)
admin.site.register(PasswordResetToken)
