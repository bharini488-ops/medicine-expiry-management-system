from django.contrib import admin
from .models import MedicineBatch, StockTransaction

admin.site.register(MedicineBatch)
admin.site.register(StockTransaction)
