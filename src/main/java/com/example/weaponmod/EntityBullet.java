package com.example.weaponmod;

import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.projectile.EntityThrowable;
import net.minecraft.util.DamageSource;
import net.minecraft.util.EnumParticleTypes;
import net.minecraft.util.math.RayTraceResult;
import net.minecraft.world.World;

public class EntityBullet extends EntityThrowable
{
    private float damage;
    private float knockback;
    private float penetration = 0.5F;
    private int lifetime = 0;
    private static final int MAX_LIFETIME = 100; // 5 seconds

    public EntityBullet(World world)
    {
        super(world);
    }

    public EntityBullet(World world, EntityLivingBase shooter, float damage, float knockback)
    {
        this(world, shooter, damage, knockback, 0.5F);
    }

    public EntityBullet(World world, EntityLivingBase shooter, float damage, float knockback, float penetration)
    {
        super(world, shooter);
        this.damage = damage;
        this.knockback = knockback;
        this.penetration = penetration;
    }

    @Override
    public void onUpdate()
    {
        super.onUpdate();
        if (!world.isRemote)
        {
            lifetime++;
            if (lifetime > MAX_LIFETIME) setDead();
        }
    }

    @Override
    protected void onImpact(RayTraceResult result)
    {
        if (result.entityHit != null)
        {
            float finalDamage = damage;
            if (result.entityHit instanceof EntityLivingBase)
            {
                EntityLivingBase target = (EntityLivingBase) result.entityHit;
                int armor = target.getTotalArmorValue();
                finalDamage = damage * Math.max(0.3F, 1.0F - (armor / 25.0F) * penetration);
            }
            result.entityHit.attackEntityFrom(DamageSource.causeThrownDamage(this, getThrower()), finalDamage);
            world.spawnParticle(EnumParticleTypes.CRIT, result.entityHit.posX, result.entityHit.posY + result.entityHit.height * 0.5D, result.entityHit.posZ, 0, 0, 0);
            // knockback along bullet motion
            double len = Math.sqrt(motionX * motionX + motionZ * motionZ);
            if (len > 0.0001D)
            {
                result.entityHit.addVelocity(motionX / len * knockback, 0.1D, motionZ / len * knockback);
                result.entityHit.velocityChanged = true;
            }
        }
        if (!world.isRemote)
        {
            setDead();
        }
    }

    @Override
    protected float getGravityVelocity()
    {
        return 0.03F; // bullet drop
    }
}
