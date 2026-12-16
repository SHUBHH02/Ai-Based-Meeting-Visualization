from django.db import migrations, models
class Migration(migrations.Migration):
    initial = True
    dependencies = []
    operations = [migrations.CreateModel(name='MeetingAudio', fields=[('id',models.BigAutoField(auto_created=True,primary_key=True,serialize=False,verbose_name='ID')),('title',models.CharField(max_length=200)),('audio_file',models.FileField(upload_to='meeting_audio/')),('uploaded_at',models.DateTimeField(auto_now_add=True)),('transcription',models.TextField(blank=True,null=True)),('status',models.CharField(default='Uploaded',max_length=50))])]
