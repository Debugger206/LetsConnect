using LetzKnct.SchedulingService.Domain;
using Microsoft.EntityFrameworkCore;

namespace LetzKnct.SchedulingService.Infrastructure;

public sealed class SchedulingDbContext : DbContext
{
    public SchedulingDbContext(DbContextOptions<SchedulingDbContext> options) : base(options)
    {
    }

    public DbSet<HostProfile> HostProfiles => Set<HostProfile>();
    public DbSet<MeetingTemplate> MeetingTemplates => Set<MeetingTemplate>();
    public DbSet<Appointment> Appointments => Set<Appointment>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<HostProfile>(entity =>
        {
            entity.ToTable("HOST_PROFILES");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.Handle).IsUnique();
            entity.Property(x => x.FullName).HasMaxLength(160).IsRequired();
            entity.Property(x => x.Handle).HasMaxLength(80).IsRequired();
            entity.Property(x => x.Email).HasMaxLength(200).IsRequired();
            entity.Property(x => x.Phone).HasMaxLength(40);
            entity.Property(x => x.HostTimezone).HasMaxLength(80).IsRequired();
            entity.Property(x => x.DefaultLocationAddress).HasMaxLength(320);
        });

        modelBuilder.Entity<MeetingTemplate>(entity =>
        {
            entity.ToTable("MEETING_TEMPLATES");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => new { x.HostId, x.Slug }).IsUnique();
            entity.Property(x => x.Slug).HasMaxLength(100).IsRequired();
            entity.Property(x => x.Title).HasMaxLength(160).IsRequired();
            entity.Property(x => x.Description).HasMaxLength(600);
            entity.Property(x => x.Mode).HasMaxLength(24).IsRequired();
            entity.Property(x => x.VideoProvider).HasMaxLength(40);
            entity.Property(x => x.LocationAddress).HasMaxLength(320);
            entity.Property(x => x.DefaultPurpose).HasMaxLength(200);
            entity.HasOne(x => x.Host)
                .WithMany(h => h.Templates)
                .HasForeignKey(x => x.HostId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Appointment>(entity =>
        {
            entity.ToTable("APPOINTMENTS");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => new { x.HostId, x.StartUtc, x.Status });
            entity.Property(x => x.TemplateTitle).HasMaxLength(160).IsRequired();
            entity.Property(x => x.AttendeeName).HasMaxLength(160).IsRequired();
            entity.Property(x => x.AttendeeEmail).HasMaxLength(200);
            entity.Property(x => x.AttendeePhone).HasMaxLength(40);
            entity.Property(x => x.Purpose).HasMaxLength(240).IsRequired();
            entity.Property(x => x.Notes).HasMaxLength(2000);
            entity.Property(x => x.Mode).HasMaxLength(24).IsRequired();
            entity.Property(x => x.LocationOrLink).HasMaxLength(400).IsRequired();
            entity.Property(x => x.Status).HasMaxLength(24).IsRequired();
            entity.HasOne(x => x.Host)
                .WithMany(h => h.Appointments)
                .HasForeignKey(x => x.HostId)
                .OnDelete(DeleteBehavior.Restrict);
        });
    }
}
