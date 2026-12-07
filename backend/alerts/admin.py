from django.contrib import admin
from .models import Notification, SystemSettings

admin.site.register(SystemSettings)
admin.site.register(Notification)
