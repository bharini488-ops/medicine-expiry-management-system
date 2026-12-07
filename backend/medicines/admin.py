from django.contrib import admin
from .models import Medicine, MedicineCategory

admin.site.register(MedicineCategory)
admin.site.register(Medicine)
